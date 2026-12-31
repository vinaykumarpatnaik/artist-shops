package com.vinaykumarpatnaik.shops.gallery;

import java.util.List;
import java.util.Set;

record Work(String id, String artistId, String artistName, String title, String kind, String medium, int year, String words, String image, String alt,
    int width, int height, List<String> feelings, List<String> colors, List<String> subjects, String state, Long publishedAt, int version, List<Choice> choices) {
  static final Set<String> KINDS = Set.of("painting", "drawing", "print", "textile", "papercut");
  static final Set<String> FEELINGS = Set.of("calm", "cozy", "playful", "bold", "dreamy", "moody", "fresh", "hopeful");
  static final Set<String> COLORS = Set.of("black", "white", "gray", "blue", "green", "yellow", "orange", "red", "pink", "brown");
  static final Set<String> SIZES = Set.of("small", "medium", "large");
  static final Set<String> STATES = Set.of("draft", "live", "hidden");

  /** A way to buy the work: the original, or a print in one size. */
  record Choice(String sku, String label, int width, int height, long price, int stock, Integer edition) {}
}
