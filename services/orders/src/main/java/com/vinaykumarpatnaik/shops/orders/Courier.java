package com.vinaykumarpatnaik.shops.orders;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** Delivers what is in the outbox: right after each change, and again on a schedule until the other side has answered. */
@Component
class Courier {
  private static final Logger log = LoggerFactory.getLogger(Courier.class);
  /** Keeps one run from going on forever. The next one starts a few seconds later. */
  private static final int MOST = 500;

  private final Outbox outbox;
  private final Gallery gallery;
  private final Payments payments;
  private final OrderDesk desk;

  Courier(Outbox outbox, Gallery gallery, Payments payments, OrderDesk desk) {
    this.outbox = outbox; this.gallery = gallery; this.payments = payments; this.desk = desk;
  }

  /** In the background, so that nobody waits for a slow gallery after their order is already safe. */
  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
  void soon(Outbox.Added added) { Thread.ofVirtual().name("courier").start(this::deliver); }

  /** The two sides are served separately, so a gallery that is away never holds a refund up. */
  void deliver() {
    deliver(Outbox.PAYMENTS);
    deliver(Outbox.GALLERY);
  }

  private void deliver(String target) {
    for (int i = 0; i < MOST; i++) {
      Outbox.Due due = outbox.take(target).orElse(null);
      if (due == null) return;
      try {
        carryOut(due.job());
        outbox.done(due);
      } catch (Gallery.Refused e) {
        log.error("The gallery refuses job {} for order {} on try {}. It stays in the outbox", due.job().kind(), due.job().orderId(), due.attempts());
        outbox.tryLater(due);
      } catch (Gallery.Away e) {
        // The rest would wait for the same silence, so this run ends here.
        outbox.tryLater(due);
        return;
      } catch (RuntimeException e) {
        log.error("Job {} for order {} failed on try {} and stays in the outbox", due.job().kind(), due.job().orderId(), due.attempts(), e);
        outbox.tryLater(due);
      }
    }
  }

  private void carryOut(Outbox.Job job) {
    switch (job.kind()) {
      case KEEP -> { if (!gallery.keep(job.orderId())) desk.holdLost(job.orderId()); }
      case RELEASE -> gallery.release(job.orderId(), job.lines());
      case REFUND -> payments.refund(job.orderId(), job.key(), job.amount());
      // If the approval was quicker than our no, settling it gives the money back.
      case STOP -> desk.settle(job.orderId(), payments.confirm(job.orderId(), false));
    }
  }
}
