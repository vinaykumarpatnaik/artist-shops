package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.orders.Shapes.Pay;

/**
 * A payment provider. Every call can be repeated with the same key and then changes nothing and gives the first answer.
 * Calls are never made inside a database transaction, because a real provider takes its time.
 */
interface Payments {
  enum Answer { APPROVED, DECLINED, ASK }

  /** @param pay what the buyer picked for this practice payment */
  Answer start(String key, long amount, String currency, Pay pay);

  /** The buyer's own yes or no, or our no when an order is cancelled before it was paid. The first answer counts. */
  Answer confirm(String key, boolean accept);

  /** @param refundKey names this one refund, so that it is never paid out twice */
  void refund(String key, String refundKey, long amount);
}
