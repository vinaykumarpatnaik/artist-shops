package com.vinaykumarpatnaik.shops.search;

import java.util.List;

public record Found(int total, int page, int pages, List<Hit> results, List<Part> understood, List<String> ignored) {
  /** @param why which of the buyer's words this work met, and how; empty when nothing was asked for */
  public record Hit(String id, String why) {}
  /** @param from the buyer's own words this came from */
  public record Part(String type, String value, String label, String from) {}
}
