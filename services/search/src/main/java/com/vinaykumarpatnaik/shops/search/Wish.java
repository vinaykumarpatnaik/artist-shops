package com.vinaykumarpatnaik.shops.search;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** What a buyer asked for, sorted into hard limits and things to rank by. Built by {@link Reader}. */
final class Wish {
  enum Sort { FEELING, COLOR, SUBJECT, TITLE }

  /**
   * Something to rank by.
   * @param place the room or occasion that suggested a feeling, or null when the buyer named the feeling
   */
  record Soft(Sort sort, String value, Lexicon.Place place) {}

  /**
   * A length limit on one choice, in millimeters.
   * @param axis {@code width}, {@code height}, {@code long} for the longer side, or {@code fit} and {@code over} for a frame of {@code low} by {@code high}
   * @param low 0 when there is no lower end, and {@code high} is 0 when there is no upper end
   */
  record Reach(String axis, long low, long high, String say) {
    /** Two millimeters either way, because artists round their sizes. */
    private static final int SLACK = 2;

    boolean allows(int width, int height) {
      int longer = Math.max(width, height), shorter = Math.min(width, height);
      return switch (axis) {
        case "fit" -> longer <= Math.max(low, high) + SLACK && shorter <= Math.min(low, high) + SLACK;
        case "over" -> longer >= Math.max(low, high) - SLACK && shorter >= Math.min(low, high) - SLACK;
        case "width" -> within(width);
        case "height" -> within(height);
        default -> within(longer);
      };
    }

    private boolean within(int side) { return side >= low - SLACK && (high == 0 || side <= high + SLACK); }
  }

  /** One end of a price range. Two ends with the same words, like "around $50", are said once. */
  record Price(long cents, String say) {}
  record Not(Lexicon.Type type, String value, String say) {}

  final List<Soft> soft = new ArrayList<>();
  final Set<String> sizes = new LinkedHashSet<>(), kinds = new LinkedHashSet<>(), artists = new LinkedHashSet<>(), shapes = new LinkedHashSet<>();
  final List<Reach> reaches = new ArrayList<>();
  final List<Not> nots = new ArrayList<>();
  Price min, max;

  final List<Found.Part> understood = new ArrayList<>();
  final List<String> ignored = new ArrayList<>();

  /** The tightest price wins. */
  void atMost(Price p) { if (max == null || p.cents() < max.cents()) max = p; }
  void atLeast(Price p) { if (min == null || p.cents() > min.cents()) min = p; }

  static boolean shaped(String shape, int width, int height) {
    return switch (shape) {
      case "tall" -> height * 10L >= width * 11L;
      case "wide" -> width * 10L >= height * 11L;
      default -> Math.abs(width - height) * 20L <= Math.max(width, height);
    };
  }
}
