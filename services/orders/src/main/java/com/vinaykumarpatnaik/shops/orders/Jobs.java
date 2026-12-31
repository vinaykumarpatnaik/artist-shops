package com.vinaykumarpatnaik.shops.orders;

import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** The clockwork. Every job may run on several servers at once, because each change locks its order and checks again. */
@Component
class Jobs {
  private static final Logger log = LoggerFactory.getLogger(Jobs.class);
  static final Duration KEEP_DETAILS = Duration.ofDays(90);

  private final OrderDesk desk;
  private final Clock clock;

  Jobs(OrderDesk desk, Clock clock) { this.desk = desk; this.clock = clock; }

  /** Unpaid orders are cancelled, and checkouts that broke off before there was an order give their pieces back. */
  void expire() {
    long now = clock.millis();
    each(desk.unpaidBefore(now), desk::expire);
    each(desk.brokenOffBefore(now - Checkout.BROKEN_OFF.toMillis()), desk::abandon);
  }

  /** Buyers' details go 90 days after the last parcel was closed. */
  void forget() {
    long before = clock.millis() - KEEP_DETAILS.toMillis();
    int all = 0, some;
    do { all += some = desk.forgetClosedBefore(before); } while (some > 0);
    if (all > 0) log.info("Erased the buyers' details of {} orders", all);
  }

  /** One order that can't be handled doesn't stop the others. */
  private static void each(List<String> ids, Consumer<String> job) {
    for (String id : ids) {
      try {
        job.accept(id);
      } catch (RuntimeException e) {
        log.error("The clean-up of order {} failed and is tried again", id, e);
      }
    }
  }

  /** Off in tests, which turn the clockwork by hand. */
  @Component
  @ConditionalOnProperty(name = "shops.orders.jobs", matchIfMissing = true)
  static class Times {
    private final Jobs jobs;
    private final Courier courier;

    Times(Jobs jobs, Courier courier) { this.jobs = jobs; this.courier = courier; }

    @Scheduled(fixedDelay = 5_000, initialDelay = 5_000) void deliver() { courier.deliver(); }

    @Scheduled(fixedDelay = 60_000, initialDelay = 10_000) void expire() { jobs.expire(); }

    @Scheduled(cron = "0 20 3 * * *", zone = "UTC") void forget() { jobs.forget(); }
  }
}
