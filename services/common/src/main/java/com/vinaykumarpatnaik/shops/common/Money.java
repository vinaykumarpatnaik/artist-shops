package com.vinaykumarpatnaik.shops.common;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.RoundingMode;

/** Money is always a whole number of cents. Nothing here uses decimals or floating point. */
public final class Money {
  public static final long MAX = 100_000_000L;
  private static final BigInteger WHOLE = BigInteger.valueOf(10_000);

  private Money() {}

  public static boolean valid(long amount) { return amount >= 0 && amount <= MAX; }

  /** Basis points: 825 means 8.25%. Halves round up. */
  public static long portion(long amount, int basisPoints) {
    return divideHalfUp(BigInteger.valueOf(amount).multiply(BigInteger.valueOf(basisPoints)), WHOLE);
  }

  /** The share of {@code amount} that belongs to {@code part} out of {@code all}, halves up. */
  public static long share(long amount, long part, long all) {
    return all == 0 ? 0 : divideHalfUp(BigInteger.valueOf(amount).multiply(BigInteger.valueOf(part)), BigInteger.valueOf(all));
  }

  private static long divideHalfUp(BigInteger a, BigInteger b) {
    return new BigDecimal(a).divide(new BigDecimal(b), 0, RoundingMode.HALF_UP).longValueExact();
  }
}
