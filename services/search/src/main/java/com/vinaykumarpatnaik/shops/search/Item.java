package com.vinaykumarpatnaik.shops.search;

import java.util.List;

/** What search needs to know about a work. Money in cents, lengths in millimetres. */
public record Item(String id, String artistId, String artistName, String title, String kind, String medium, String words, List<String> feelings, List<String> colors,
    List<String> subjects, long publishedAt, List<Choice> choices) {
  public record Choice(int width, int height, long price, int stock) {}
}
