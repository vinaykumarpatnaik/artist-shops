package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.orders.Shapes.Pay;
import java.util.Locale;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** A payment provider that moves no money. It keeps books like a real one, so the rules around it can be checked. */
@Component
class PracticePayments implements Payments {
  private final JdbcClient db;

  PracticePayments(JdbcClient db) { this.db = db; }

  @Override
  public Answer start(String key, long amount, String currency, Pay pay) {
    String state = switch (pay) { case APPROVE -> "approved"; case DECLINE -> "declined"; case ASK -> "ask"; };
    db.sql("insert into practice_payments (key, amount, state) values (:key, :amount, :state) on conflict do nothing")
        .param("key", key).param("amount", amount).param("state", state).update();
    return answer(key);
  }

  @Override
  public Answer confirm(String key, boolean accept) {
    db.sql("update practice_payments set state = :state where key = :key and state = 'ask'")
        .param("state", accept ? "approved" : "declined").param("key", key).update();
    return answer(key);
  }

  @Override
  @Transactional
  public void refund(String key, String refundKey, long amount) {
    long paid = db.sql("select amount from practice_payments where key = :key and state = 'approved' for update")
        .param("key", key).query(Long.class).optional().orElseThrow(() -> new IllegalStateException("Nothing was paid for this order."));
    boolean first = db.sql("insert into practice_refunds (key, payment, amount) values (:refund, :key, :amount) on conflict do nothing")
        .param("refund", refundKey).param("key", key).param("amount", amount).update() == 1;
    long back = db.sql("select coalesce(sum(amount), 0) from practice_refunds where payment = :key").param("key", key).query(Long.class).single();
    if (first && back > paid) throw new IllegalStateException("A refund can't be larger than the payment.");
  }

  /** A payment that was never started was never paid. */
  private Answer answer(String key) {
    return db.sql("select state from practice_payments where key = :key").param("key", key).query(String.class).optional()
        .map(state -> Answer.valueOf(state.toUpperCase(Locale.ROOT))).orElse(Answer.DECLINED);
  }
}
