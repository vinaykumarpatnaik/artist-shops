package com.vinaykumarpatnaik.shops.search;

import com.vinaykumarpatnaik.shops.search.Words.Token;
import java.util.List;
import java.util.Locale;

/**
 * A price, a price range, a length or a frame size in a buyer's words.
 * @param end the word after it
 * @param how one of {@code below}, {@code upTo}, {@code above}, {@code from}, {@code around}, {@code between}
 * @param first in hundredths: cents for money, hundredths of {@code unit} for lengths. {@code second} is the other end or the other side
 * @param unit null for money
 * @param axis {@code width}, {@code height} or {@code long}
 * @param frame how to say a frame size, "24 by 36 in" or "A4", or null when it isn't one
 */
record Amount(int end, String how, long first, long second, String unit, String axis, String frame) {
  private static final Lexicon LEX = Lexicon.IT;
  /** "24 x 36" is in inches, but nobody means 90 inches. */
  private static final long MOST_INCHES = 72_00;
  /** "50 to 100" is a price even with no sign, but "2 to 3" is not. */
  private static final long LEAST_BARE_RANGE = 20_00;

  /** One number with what stands right by it. {@code money} is true when it has a sign or a word like "dollars". */
  record Number(long value, boolean money, String unit, int end) {}

  static Amount at(List<Token> t, int start) {
    int i = start;
    String how = null;
    for (int n = 0; n < 2; n++) {
      var said = LEX.compare.at(t, i);
      if (said == null) break;
      how = said.value();
      i = said.end();
    }
    // "within a $100 budget"
    if (how != null && isWord(t, i) && i + 1 < t.size() && !t.get(i + 1).is(Words.WORD) && !t.get(i + 1).is(Words.STOP) && LEX.meanings.has(t.get(i).word()) && number(t, i) == null && number(t, i + 1) != null) i++;
    int[] paper = i + 1 < t.size() && t.get(i).end() == t.get(i + 1).start() ? LEX.papers.get(t.get(i).word() + t.get(i + 1).word()) : null;
    if (paper != null) return new Amount(i + 2, how == null ? "upTo" : how, paper[0] * 100L, paper[1] * 100L, "mm", "fit", (t.get(i).word() + t.get(i + 1).word()).toUpperCase(Locale.ROOT));
    Number a = number(t, i);
    if (a == null) return null;
    i = a.end();

    if (!a.money() && isWord(t, i) && LEX.times.contains(t.get(i).word())) {
      Number b = number(t, i + 1);
      if (b != null && !b.money()) {
        i = b.end();
        Number depth = isWord(t, i) && LEX.times.contains(t.get(i).word()) ? number(t, i + 1) : null;
        if (depth != null) i = depth.end();
        String unit = b.unit() != null ? b.unit() : a.unit() != null ? a.unit() : depth != null && depth.unit() != null ? depth.unit() : Math.max(a.value(), b.value()) > MOST_INCHES ? "cm" : "in";
        var after = LEX.trailing.at(t, i);
        return new Amount(after == null ? i : after.end(), how == null ? after == null ? "upTo" : after.value() : how, a.value(), b.value(), unit, "fit", Words.number(a.value()) + " by " + Words.number(b.value()) + " " + unit);
      }
    }

    Number b = null;
    boolean dash = i < t.size() && t.get(i).is(Words.DASH);
    if (dash || isWord(t, i) && LEX.rangeWords.contains(t.get(i).word()) && ("between".equals(how) || !LEX.and.contains(t.get(i).word()))) b = number(t, i + 1);
    String unit = a.unit();
    boolean money = a.money();
    if (b != null) {
      if (b.unit() != null) unit = b.unit();
      money = money || b.money();
      if (how == null && !money && unit == null && Math.min(a.value(), b.value()) < LEAST_BARE_RANGE) return null;
      how = "between";
      i = b.end();
    }
    if (money) unit = null;
    String axis = "long";
    if (unit != null) {
      var side = LEX.axes.at(t, i);
      if (side != null) { axis = side.value(); i = side.end(); }
    }
    if (i < t.size() && t.get(i).is(Words.PLUS)) { how = "from"; i++; }
    var after = LEX.trailing.at(t, i);
    if (after != null) { i = after.end(); if (how == null) how = after.value(); }
    // A number alone, or a count like "about 3 prints", is neither a price nor a size.
    if (unit == null && !money && (how == null || isWord(t, i) && LEX.counted.contains(t.get(i).word()))) return null;
    long first = b == null ? a.value() : Math.min(a.value(), b.value()), second = b == null ? 0 : Math.max(a.value(), b.value());
    return new Amount(i, how == null || b == null && how.equals("between") ? "upTo" : how, first, second, unit, axis, null);
  }

  /** A number in digits or words, with its money sign or its unit. */
  static Number number(List<Token> t, int start) {
    int i = start;
    boolean money = i < t.size() && t.get(i).is(Words.MONEY);
    if (money) i++;
    if (i >= t.size()) return null;
    long value;
    if (t.get(i).is(Words.NUMBER)) { value = Words.hundredths(t.get(i).word()); i++; }
    else {
      var said = LEX.numbers.at(t, i);
      if (said == null) return null;
      value = said.value() * 100;
      i = said.end();
    }
    if (value < 0) return null;
    if (isWord(t, i) && LEX.thousand.contains(t.get(i).word())) { value *= 1000; i++; }
    if (money) return new Number(value, true, null, isWord(t, i) && LEX.moneyWords.contains(t.get(i).word()) ? i + 1 : i);
    if (i < t.size() && t.get(i).is(Words.MONEY) && !(i + 1 < t.size() && t.get(i + 1).is(Words.NUMBER))) return new Number(value, true, null, i + 1);
    if (isWord(t, i) && LEX.moneyWords.contains(t.get(i).word())) return new Number(value, true, null, i + 1);
    if (i < t.size() && t.get(i).is(Words.INCH)) return new Number(value, false, "in", i + 1);
    if (i < t.size() && t.get(i).is(Words.FOOT)) return new Number(value, false, "ft", i + 1);
    var unit = LEX.units.at(t, i);
    return unit == null || !isUnit(t, i) ? new Number(value, false, null, i) : new Number(value, false, unit.value(), unit.end());
  }

  /** "in" is inches when it touches the number or nothing it could belong to follows: "24in", "24 in wide", but not "24 in blue". */
  private static boolean isUnit(List<Token> t, int i) {
    if (!t.get(i).word().equals("in") || t.get(i).start() == t.get(i - 1).end() || !isWord(t, i + 1)) return true;
    String next = t.get(i + 1).word();
    return LEX.times.contains(next) || LEX.rangeWords.contains(next) || LEX.axes.at(t, i + 1) != null || LEX.trailing.at(t, i + 1) != null;
  }

  private static boolean isWord(List<Token> t, int i) { return i < t.size() && t.get(i).is(Words.WORD); }
}
