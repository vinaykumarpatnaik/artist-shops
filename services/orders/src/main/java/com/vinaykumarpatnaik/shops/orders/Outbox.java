package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.orders.Shapes.BasketLine;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * What still has to be told to the gallery or the payment provider. A job is written in the same transaction as the change
 * that causes it. Jobs for one order go out in the order they were written, and may go out twice: both sides accept repeats.
 */
@Component
class Outbox {
  static final String GALLERY = "gallery", PAYMENTS = "payments";

  enum Kind {
    KEEP(GALLERY), RELEASE(GALLERY), REFUND(PAYMENTS), STOP(PAYMENTS);

    final String target;

    Kind(String target) { this.target = target; }
  }

  /**
   * @param lines for RELEASE: what goes back on sale, or null for everything
   * @param key for REFUND: names this one refund
   */
  record Job(Kind kind, String orderId, List<BasketLine> lines, String key, long amount) {}

  record Due(long id, Job job, int attempts) {}

  /** Tells the courier, once the transaction is through, that there is something to deliver. */
  record Added() {}

  /** A courier that says nothing for this long is taken to be gone, and the job is handed out again. */
  private static final Duration LEASE = Duration.ofSeconds(60);
  private static final long FIRST_WAIT = 2_000, LONGEST_WAIT = 300_000;

  private final JdbcClient db;
  private final JsonMapper json;
  private final Clock clock;
  private final ApplicationEventPublisher events;

  Outbox(JdbcClient db, JsonMapper json, Clock clock, ApplicationEventPublisher events) {
    this.db = db; this.json = json; this.clock = clock; this.events = events;
  }

  void keep(String orderId) { add(new Job(Kind.KEEP, orderId, null, null, 0)); }

  /** @param lines null for everything */
  void release(String orderId, List<BasketLine> lines) { add(new Job(Kind.RELEASE, orderId, lines, null, 0)); }

  void refund(String orderId, String key, long amount) { add(new Job(Kind.REFUND, orderId, null, key, amount)); }

  void stopPayment(String orderId) { add(new Job(Kind.STOP, orderId, null, null, 0)); }

  private void add(Job job) {
    db.sql("insert into outbox (target, order_id, job, due_at) values (:target, :order, :job, :due)").param("target", job.kind().target)
        .param("order", job.orderId()).param("job", json.writeValueAsString(job)).param("due", clock.millis()).update();
    events.publishEvent(new Added());
  }

  /** Hands out the next job that is due, to one courier only. Nothing overtakes an earlier job of the same order. */
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  Optional<Due> take(String target) {
    return db.sql("""
        update outbox set due_at = :lease, attempts = attempts + 1 where id = (
          select o.id from outbox o where o.target = :target and o.due_at <= :now
            and not exists (select 1 from outbox e where e.target = o.target and e.order_id = o.order_id and e.id < o.id)
          order by o.due_at, o.id limit 1 for update skip locked)
        returning id, job, attempts""")
        .param("lease", clock.millis() + LEASE.toMillis()).param("target", target).param("now", clock.millis())
        .query((r, n) -> new Due(r.getLong("id"), json.readValue(r.getString("job"), Job.class), r.getInt("attempts"))).optional();
  }

  void done(Due due) { db.sql("delete from outbox where id = :id").param("id", due.id()).update(); }

  void tryLater(Due due) {
    long wait = Math.min(LONGEST_WAIT, FIRST_WAIT << Math.min(due.attempts() - 1, 10));
    db.sql("update outbox set due_at = :due where id = :id").param("due", clock.millis() + wait).param("id", due.id()).update();
  }
}
