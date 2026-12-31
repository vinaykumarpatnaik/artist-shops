package com.vinaykumarpatnaik.shops.search;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Cuts text into words, and compares words. Every rule here is in contract/SEARCH.md, because a second copy in TypeScript must agree. */
final class Words {
  static final char WORD = 'w', NUMBER = 'n', MONEY = '$', DASH = '-', PLUS = '+', INCH = '"', FOOT = '\'', COMMA = ',', STOP = '.';

  /**
   * One word, number or mark.
   * @param word the folded word; a number keeps its digits; empty for marks
   * @param start where it begins in the text, and {@code end} is just after it
   */
  record Token(char sort, String word, int start, int end) {
    boolean is(char other) { return sort == other; }
  }

  // Every repeat is a plain class or has a small limit, so no text can make this slow.
  private static final Pattern TOKEN = Pattern.compile(
      "[0-9]{1,3}(?:,[0-9]{3}){1,3}(?![0-9])(?:\\.[0-9]{1,9})?|[0-9]+(?:\\.[0-9]{1,9}|\u00BD)?|[\\p{L}\\p{M}]+(?:'[\\p{L}\\p{M}]+){0,3}|[$\u20AC\u00A3&+\"'~-]|[,.;:!?()\\n]");
  private static final Pattern MARKS = Pattern.compile("\\p{M}+");
  private static final String FROM = "\u2018\u2019\u02BC\u201C\u201D\u2033\u2032\u2010\u2011\u2012\u2013\u2014\u2212\u00D7\u00A0\t\r", TO = "'''\"\"\"'------x   ";

  private Words() {}

  /** Curly quotes, long dashes and the like become plain ones. One character for one, so places in the text stay the same. */
  static String plain(String text) {
    StringBuilder out = new StringBuilder(text.length());
    for (int i = 0; i < text.length(); i++) {
      int at = FROM.indexOf(text.charAt(i));
      out.append(at < 0 ? text.charAt(i) : TO.charAt(at));
    }
    return out.toString();
  }

  static List<Token> split(String text) {
    List<Token> all = new ArrayList<>();
    Matcher m = TOKEN.matcher(plain(text));
    while (m.find()) {
      String raw = m.group();
      char c = raw.charAt(0);
      if (c >= '0' && c <= '9') all.add(new Token(NUMBER, raw.replace(",", ""), m.start(), m.end()));
      else if (c == '$' || c == '\u20AC' || c == '\u00A3') all.add(new Token(MONEY, "", m.start(), m.end()));
      else if (c == '&') all.add(new Token(WORD, "and", m.start(), m.end()));
      else if (c == '~') all.add(new Token(WORD, "around", m.start(), m.end()));
      else if (c == '-' || c == '+' || c == '"' || c == '\'' || c == ',') all.add(new Token(c, "", m.start(), m.end()));
      else if (".;:!?()\n".indexOf(c) >= 0) all.add(new Token(STOP, "", m.start(), m.end()));
      else all.add(new Token(WORD, fold(raw), m.start(), m.end()));
    }
    return meaningful(all);
  }

  /** A dash only says something before a number, and an inch mark or a plus only right after one. */
  private static List<Token> meaningful(List<Token> all) {
    List<Token> kept = new ArrayList<>();
    for (int i = 0; i < all.size(); i++) {
      Token t = all.get(i);
      boolean afterNumber = i > 0 && all.get(i - 1).is(NUMBER) && all.get(i - 1).end() == t.start(), beforeNumber = i + 1 < all.size() && (all.get(i + 1).is(NUMBER) || all.get(i + 1).is(MONEY));
      // "the 90's" is not 90 feet.
      if (t.is(FOOT) && i + 1 < all.size() && all.get(i + 1).is(WORD) && all.get(i + 1).start() == t.end()) continue;
      if (t.is(DASH) ? beforeNumber : !(t.is(INCH) || t.is(FOOT) || t.is(PLUS)) || afterNumber) kept.add(t);
    }
    return kept;
  }

  /** Lower case, no accents, no apostrophes, no possessive ending. */
  static String fold(String word) {
    String t = MARKS.matcher(Normalizer.normalize(plain(word), Normalizer.Form.NFD)).replaceAll("").toLowerCase(Locale.ROOT);
    if (t.endsWith("'s")) t = t.substring(0, t.length() - 2);
    return t.replace("'", "");
  }

  /** Takes a plural ending off. Rough on purpose: both sides of a comparison go through it. */
  static String stem(String word) {
    int n = word.length();
    if (n > 4 && word.endsWith("ies")) return word.substring(0, n - 3) + "y";
    if (n > 4 && (word.endsWith("sses") || word.endsWith("shes") || word.endsWith("ches") || word.endsWith("xes") || word.endsWith("zes"))) return word.substring(0, n - 2);
    if (n > 3 && word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us") && !word.endsWith("is")) return word.substring(0, n - 1);
    return word;
  }

  /** How many slips apart two words are (a letter added, missing or changed, or two swapped), or 9 when more than {@code most}. */
  static int slips(String a, String b, int most) {
    if (Math.abs(a.length() - b.length()) > most) return 9;
    int[] before = new int[b.length() + 1], last = new int[b.length() + 1], now = new int[b.length() + 1];
    for (int j = 0; j <= b.length(); j++) last[j] = j;
    for (int i = 1; i <= a.length(); i++) {
      now[0] = i;
      for (int j = 1; j <= b.length(); j++) {
        int d = Math.min(Math.min(last[j] + 1, now[j - 1] + 1), last[j - 1] + (a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1));
        if (i > 1 && j > 1 && a.charAt(i - 1) == b.charAt(j - 2) && a.charAt(i - 2) == b.charAt(j - 1)) d = Math.min(d, before[j - 2] + 1);
        now[j] = d;
      }
      int[] spare = before; before = last; last = now; now = spare;
    }
    return last[b.length()] <= most ? last[b.length()] : 9;
  }

  /** Whether {@code other} has every letter of {@code word}: a letter left out or two swapped, the commonest slips. */
  static boolean keepsLetters(String word, String other) {
    StringBuilder left = new StringBuilder(other);
    for (int i = 0; i < word.length(); i++) {
      int at = left.indexOf(word.substring(i, i + 1));
      if (at < 0) return false;
      left.deleteCharAt(at);
    }
    return true;
  }

  /** "a", "a and b", "a, b, and c". */
  static String list(List<String> parts) {
    int n = parts.size();
    if (n < 3) return String.join(" and ", parts);
    return String.join(", ", parts.subList(0, n - 1)) + ", and " + parts.get(n - 1);
  }

  /** First letter a to z made a capital. Other letters stay, so both copies of this code agree. */
  static String capital(String t) {
    return !t.isEmpty() && t.charAt(0) >= 'a' && t.charAt(0) <= 'z' ? (char) (t.charAt(0) - 32) + t.substring(1) : t;
  }

  /** First letter made small, unless the next is a capital too, as in "MDF board". */
  static String small(String t) {
    boolean first = !t.isEmpty() && t.charAt(0) >= 'A' && t.charAt(0) <= 'Z', second = t.length() > 1 && t.charAt(1) >= 'A' && t.charAt(1) <= 'Z';
    return first && !second ? (char) (t.charAt(0) + 32) + t.substring(1) : t;
  }

  /** Cuts without splitting a character that takes two places. */
  static String cut(String t, int most) {
    if (t.length() <= most) return t;
    return t.substring(0, Character.isHighSurrogate(t.charAt(most - 1)) ? most - 1 : most);
  }

  /** The number in hundredths, or -1 when it is too long to be a price or a size. */
  static long hundredths(String digits) {
    int half = digits.indexOf('\u00BD'), dot = digits.indexOf('.');
    String whole = half >= 0 ? digits.substring(0, half) : dot >= 0 ? digits.substring(0, dot) : digits;
    if (whole.length() > 8) return -1;
    String part = half >= 0 ? "50" : dot >= 0 ? (digits.substring(dot + 1) + "0").substring(0, 2) : "00";
    return Long.parseLong(whole) * 100 + Long.parseLong(part);
  }

  static long millimeters(long hundredths, String unit) {
    return switch (unit) {
      case "cm" -> (hundredths + 5) / 10;
      case "mm" -> (hundredths + 50) / 100;
      case "ft" -> (hundredths * 3048 + 500) / 1000;
      default -> (hundredths * 254 + 500) / 1000;
    };
  }

  static String number(long hundredths) {
    long rest = hundredths % 100;
    return hundredths / 100 + (rest == 0 ? "" : rest % 10 == 0 ? "." + rest / 10 : "." + (rest < 10 ? "0" : "") + rest);
  }
}
