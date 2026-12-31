package com.vinaykumarpatnaik.shops.gallery;

import java.util.function.Predicate;
import java.util.regex.Pattern;
import com.vinaykumarpatnaik.shops.common.Text;

/** Readable ids for addresses, made once from a name and never changed after. */
final class Ids {
  private static final Pattern SKU = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._-]{0,79}");

  private Ids() {}

  static boolean isSku(String t) { return t != null && SKU.matcher(t).matches(); }

  static String slug(String text, int max, String otherwise) {
    String t = Text.fold(text).replaceAll("['\u2019]", "").replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
    if (t.length() > max) t = t.substring(0, max).replaceAll("-+[^-]*$", "");
    // The studio has a page at /works/new, so nothing else may have that address.
    return t.isEmpty() || t.equals("new") ? otherwise : t;
  }

  /** Tries the name, then name-2, name-3 and so on until {@code claimed} accepts one. It must claim the id, not only look. */
  static String claim(String base, Predicate<String> claimed) {
    for (int n = 1; n < 1000; n++) {
      String id = n == 1 ? base : base + "-" + n;
      if (claimed.test(id)) return id;
    }
    throw new IllegalStateException("No free id after 1000 tries");
  }
}
