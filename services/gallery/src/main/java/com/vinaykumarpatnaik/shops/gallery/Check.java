package com.vinaykumarpatnaik.shops.gallery;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.common.Text;

/** Collects everything wrong with a form, so people can fix it in one go. Text is cleaned but never cut short without saying so. */
final class Check {
  private final Map<String, String> problems = new LinkedHashMap<>();

  void add(String field, String message) { problems.putIfAbsent(field, message); }

  void need(boolean ok, String field, String message) { if (!ok) add(field, message); }

  String line(String field, String value, int max) { return within(field, Text.line(value, Integer.MAX_VALUE), max); }

  String block(String field, String value, int max) { return within(field, Text.block(value, Integer.MAX_VALUE), max); }

  int number(String field, Integer value, int min, int max, String message) {
    need(value != null && value >= min && value <= max, field, message);
    return value == null ? 0 : value;
  }

  String oneOf(String field, String value, Set<String> allowed, String message) {
    need(value != null && allowed.contains(value), field, message);
    return value;
  }

  List<String> someOf(String field, List<String> values, Set<String> allowed, String message) {
    if (values == null) return List.of();
    // Set.of() refuses to look for null, and a request may hold one.
    need(values.stream().allMatch(v -> v != null && allowed.contains(v)), field, message);
    return List.copyOf(new LinkedHashSet<>(values.stream().filter(v -> v != null).toList()));
  }

  /** Throws when anything was wrong. */
  void done() { if (!problems.isEmpty()) throw Problem.fields(problems); }

  private String within(String field, String text, int max) {
    int length = text.codePointCount(0, text.length());
    need(length <= max, field, "Keep this to " + max + " characters. It has " + length + " now.");
    return text;
  }
}
