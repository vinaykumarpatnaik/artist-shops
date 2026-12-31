package com.vinaykumarpatnaik.shops.search;

import com.vinaykumarpatnaik.shops.search.Lexicon.Type;
import com.vinaykumarpatnaik.shops.search.Words.Token;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** One work with its words already sorted out, so a search only has to compare. */
final class Shelf {
  private static final Lexicon LEX = Lexicon.IT;

  final Item item;
  final Set<String> feelings, colors;
  /** Subject key to the artist's own word for it: {@code sea} to "waves". */
  final Map<String, String> subjects = new HashMap<>();
  final Set<String> titled = new HashSet<>(), madeWith = new HashSet<>();
  /** Keys found in the artist's words, with the number of the word where each was found first. Feelings are {@code feeling:calm}. */
  final Map<String, Integer> wrote = new HashMap<>();
  /** The whole title as folded words, for a buyer who types it. */
  final String title;
  final boolean inStock;

  Shelf(Item item) {
    this.item = item;
    feelings = new HashSet<>(item.feelings());
    colors = new HashSet<>(item.colors());
    for (String subject : item.subjects()) for (String key : keys(Words.split(subject)).keySet()) subjects.putIfAbsent(key, subject);
    List<Token> name = Words.split(item.title());
    title = joined(name, 0, name.size());
    titled.addAll(keys(name).keySet());
    madeWith.addAll(keys(Words.split(item.medium())).keySet());
    readWords(Words.split(item.words()));
    inStock = item.choices().stream().anyMatch(c -> c.stock() > 0);
  }

  /** Known subjects and techniques, and words with no other meaning as they are. */
  private static Map<String, Integer> keys(List<Token> tokens) {
    Map<String, Integer> found = new HashMap<>();
    for (int i = 0; i < tokens.size(); ) {
      if (!tokens.get(i).is(Words.WORD)) { i++; continue; }
      var hit = LEX.meaning(tokens, i);
      if (hit == null) found.putIfAbsent(Words.stem(tokens.get(i).word()), i);
      else if (hit.value().type() == Type.SUBJECT || hit.value().type() == Type.TECHNIQUE) found.putIfAbsent(hit.value().value(), i);
      i = hit == null ? i + 1 : hit.end();
    }
    return found;
  }

  private void readWords(List<Token> tokens) {
    for (int i = 0; i < tokens.size(); ) {
      if (!tokens.get(i).is(Words.WORD)) { i++; continue; }
      var hit = LEX.inProse(tokens, i);
      String key = hit == null ? LEX.meaning(tokens, i) == null ? Words.stem(tokens.get(i).word()) : null
          : hit.value().type() == Type.FEELING ? "feeling:" + hit.value().value() : hit.value().type() == Type.COLOR ? null : hit.value().value();
      if (key != null && !LEX.denied(tokens, i)) wrote.putIfAbsent(key, i);
      i = hit == null ? i + 1 : hit.end();
    }
  }

  /** Up to eight of the artist's words around word {@code at}, exactly as written and within one sentence. */
  String quote(int at) {
    String text = item.words(), plain = Words.plain(text);
    List<Token> t = Words.split(text);
    int from = at, to = at + 1;
    while (from > 0 && joins(plain, t, from - 1)) from--;
    while (to < t.size() && joins(plain, t, to - 1)) to++;
    // Commas don't end a quote and don't count as words.
    int[] words = new int[to - from];
    int n = 0, here = 0;
    for (int i = from; i < to; i++) if (!t.get(i).is(Words.COMMA)) { if (i == at) here = n; words[n++] = i; }
    int first = n <= 8 ? 0 : here >= n - 8 ? n - 8 : Math.max(0, here - 3), last = Math.min(n, first + 8) - 1;
    if (last < n - 1) while (last > here && LEX.notAtEnd.contains(t.get(words[last]).word())) last--;
    return text.substring(t.get(words[first]).start(), t.get(words[last]).end());
  }

  /** Whether word {@code i} and the next belong to one quote: words, numbers and commas with only spaces between. */
  private static boolean joins(String plain, List<Token> t, int i) {
    if (!quotable(t.get(i)) || !quotable(t.get(i + 1))) return false;
    for (int c = t.get(i).end(); c < t.get(i + 1).start(); c++) if (plain.charAt(c) != ' ') return false;
    return true;
  }

  private static boolean quotable(Token t) { return t.is(Words.COMMA) || t.is(Words.NUMBER) || t.is(Words.WORD); }

  static String joined(List<Token> tokens, int from, int to) {
    StringBuilder out = new StringBuilder();
    for (int i = from; i < to; i++) if (!tokens.get(i).word().isEmpty()) out.append(out.isEmpty() ? "" : " ").append(tokens.get(i).word());
    return out.toString();
  }
}
