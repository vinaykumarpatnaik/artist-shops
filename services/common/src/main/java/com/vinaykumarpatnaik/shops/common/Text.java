package com.vinaykumarpatnaik.shops.common;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Pattern;

/** Cleans text that people typed, before it is checked or saved. */
public final class Text {
  /** Control, invisible and direction-changing characters, which can hide or reorder text. */
  private static final Pattern HIDDEN = Pattern.compile(
      "[\\u0000-\\u0008\\u000B-\\u001F\\u007F-\\u009F\\u00AD\\u061C\\u180E\\u200B\\u200E\\u200F\\u202A-\\u202E\\u2060-\\u206F\\uFEFF\\uFFF9-\\uFFFB]");
  // One @, something either side, a dot in the domain. Only a real message proves an address.
  private static final Pattern EMAIL = Pattern.compile("^[^\\s@<>\"',;:\\\\()\\[\\]]{1,64}@[^\\s@<>\"',;:\\\\()\\[\\]]+\\.[^\\s@<>\"',;:\\\\()\\[\\].]{2,}$");
  private static final Pattern SLUG = Pattern.compile("^[a-z0-9]+(-[a-z0-9]+)*$");

  private Text() {}

  public static String line(String value, int max) {
    if (value == null) return "";
    String t = Normalizer.normalize(value, Normalizer.Form.NFC).replaceAll("[\\r\\n\\t]+", " ");
    return cut(HIDDEN.matcher(t).replaceAll("").replaceAll(" {2,}", " ").strip(), max);
  }

  public static String block(String value, int max) {
    if (value == null) return "";
    String t = Normalizer.normalize(value, Normalizer.Form.NFC).replaceAll("\\r\\n?", "\n").replace('\t', ' ');
    return cut(HIDDEN.matcher(t).replaceAll("").replaceAll("\\n{3,}", "\n\n").strip(), max);
  }

  /** Lower case without accents, for matching. */
  public static String fold(String value) {
    return Normalizer.normalize(value, Normalizer.Form.NFD).replaceAll("\\p{M}+", "").toLowerCase(Locale.ROOT);
  }

  public static boolean isEmail(String t) { return t.length() <= 254 && EMAIL.matcher(t).matches(); }

  public static boolean isSlug(String t) { return t.length() <= 60 && SLUG.matcher(t).matches(); }

  /** Cuts by whole characters, so an emoji is never split in half. */
  private static String cut(String t, int max) {
    return t.codePointCount(0, t.length()) <= max ? t : t.substring(0, t.offsetByCodePoints(0, max)).strip();
  }
}
