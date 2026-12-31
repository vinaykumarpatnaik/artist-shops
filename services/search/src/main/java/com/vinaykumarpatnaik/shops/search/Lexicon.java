package com.vinaykumarpatnaik.shops.search;

import com.vinaykumarpatnaik.shops.search.Words.Token;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The words we know, read once from contract/lexicon.json. All word data lives there and none in the code. */
final class Lexicon {
  enum Type { FEELING, COLOR, SHADE, KIND, TECHNIQUE, SIZE, SHAPE, PLACE, SUBJECT, ARTIST, CHEAP, NEGATION, HEDGE, FILLER }
  record Meaning(Type type, String value) {}
  record Place(String say, String feeling) {}
  record Hit<T>(T value, int end) {}

  /** Finds the longest known phrase that starts at a word: as written first, then without plural endings. */
  static final class Phrases<T> {
    private final Map<String, T> exact = new LinkedHashMap<>(), stems = new HashMap<>();
    private int longest = 1;

    /** The first meaning given to a phrase stays. */
    void add(String phrase, T value) {
      String[] words = phrase.split(" ");
      longest = Math.max(longest, words.length);
      exact.putIfAbsent(phrase, value);
      for (int i = 0; i < words.length; i++) words[i] = Words.stem(words[i]);
      stems.putIfAbsent(String.join(" ", words), value);
    }

    void addAll(JsonNode phrases, T value) { for (JsonNode p : phrases) add(p.asString(), value); }

    Hit<T> at(List<Token> tokens, int start) {
      String[] keys = new String[longest], plain = new String[longest];
      int n = 0;
      for (; n < longest && start + n < tokens.size() && tokens.get(start + n).is(Words.WORD); n++) {
        String word = tokens.get(start + n).word();
        keys[n] = n == 0 ? word : keys[n - 1] + " " + word;
        plain[n] = n == 0 ? Words.stem(word) : plain[n - 1] + " " + Words.stem(word);
      }
      for (int i = n - 1; i >= 0; i--) {
        T found = exact.get(keys[i]);
        if (found == null) found = stems.get(plain[i]);
        if (found != null) return new Hit<>(found, start + i + 1);
      }
      return null;
    }

    boolean has(String word) { return exact.containsKey(word) || stems.containsKey(Words.stem(word)); }
  }

  static final Lexicon IT = new Lexicon();

  final Phrases<Meaning> meanings = new Phrases<>();
  final Phrases<String> compare = new Phrases<>(), trailing = new Phrases<>(), units = new Phrases<>(), axes = new Phrases<>();
  final Phrases<Long> numbers = new Phrases<>();
  /** What counts in an artist's own words: feelings, subjects, techniques and colors, without words that often mean something else. */
  final Phrases<Meaning> prose = new Phrases<>();
  final Set<String> or, and, shades, negationEnds, proseNegations, counted, moneyWords, thousand, nameCues, rangeWords, times, the, a, notAtEnd, roomMoods, rooms;
  final Map<String, String> feelings = new LinkedHashMap<>(), colors = new LinkedHashMap<>(), kinds = new LinkedHashMap<>(), kindSay = new HashMap<>(), sizes = new LinkedHashMap<>(),
      shapes = new LinkedHashMap<>(), techniques = new HashMap<>(), subjectSay = new HashMap<>();
  /** Paper sizes by name, width and height in millimeters. */
  final Map<String, int[]> papers = new HashMap<>();
  final Map<String, List<String>> wider = new HashMap<>();
  final List<Place> places = new ArrayList<>();
  final int smallUpTo, mediumUpTo;
  final long cheapUpTo;
  final String sign;
  /** Single words a slip of the keys can be put right to, by first letter. The number says how useful the word is: 0 has a meaning, 2 is a filler. */
  final Map<Character, Map<String, Integer>> spellings = new HashMap<>();
  /** Every word that is part of any phrase, so it is never taken for a slip. */
  private final Set<String> known = new HashSet<>();
  private final Set<String> realWords, notInProse;
  final JsonNode listing, questions;

  private Lexicon() {
    JsonNode all;
    try (InputStream in = Lexicon.class.getResourceAsStream("lexicon.json")) { all = JsonMapper.shared().readTree(in); }
    catch (IOException e) { throw new UncheckedIOException(e); }
    notInProse = set(all.get("notInProse"));

    each(all.get("feelings"), (key, v) -> { feelings.put(key, v.get("label").asString()); learn(v.get("words"), Type.FEELING, key); prose.addAll(v.get("prose"), new Meaning(Type.FEELING, key)); });
    each(all.get("colors"), (key, v) -> { colors.put(key, v.get("label").asString()); learn(v.get("words"), Type.COLOR, key); });
    each(all.get("kinds"), (key, v) -> { kinds.put(key, v.get("label").asString()); kindSay.put(key, v.get("say").asString()); learn(v.get("words"), Type.KIND, key); });
    each(all.get("techniques"), (key, v) -> { techniques.put(key, v.get("kind").asString()); learn(v.get("words"), Type.TECHNIQUE, key); });
    each(all.get("sizes"), (key, v) -> { sizes.put(key, v.get("label").asString()); learn(v.get("words"), Type.SIZE, key); });
    each(all.get("shapes"), (key, v) -> { shapes.put(key, v.get("label").asString()); learn(v.get("words"), Type.SHAPE, key); });
    for (JsonNode v : all.get("places")) { learn(v.get("words"), Type.PLACE, String.valueOf(places.size())); places.add(new Place(v.get("say").asString(), v.get("feeling").asString())); }
    each(all.get("subjects"), (key, v) -> learn(v, Type.SUBJECT, key));
    each(all.get("wider"), (key, v) -> { wider.put(key, List.copyOf(strings(v.get("holds")))); learn(v.get("words"), Type.SUBJECT, key); });
    each(all.get("subjectSay"), (key, v) -> subjectSay.put(key, v.asString()));
    learn(all.get("money").get("cheap").get("words"), Type.CHEAP, "");
    learn(all.get("negations"), Type.NEGATION, "");
    learn(all.get("hedges"), Type.HEDGE, "");
    // Artists use the same words for subjects, techniques and colors.
    for (var e : meanings.exact.entrySet()) {
      Type t = e.getValue().type();
      if (t == Type.SUBJECT || t == Type.TECHNIQUE || t == Type.COLOR) prose.add(e.getKey(), e.getValue());
    }

    each(all.get("compare"), (key, v) -> compare.addAll(v, key));
    each(all.get("trailing"), (key, v) -> trailing.addAll(v, key));
    each(all.get("units"), (key, v) -> units.addAll(v, key));
    each(all.get("axes"), (key, v) -> axes.addAll(v, key));
    each(all.get("numbers"), (key, v) -> numbers.add(key, v.asLong()));
    each(all.get("papers"), (key, v) -> papers.put(key, new int[] {v.get(0).asInt(), v.get(1).asInt()}));
    learn(all.get("fillers"), Type.FILLER, "");
    // Without a number, "under", "dollars" or "inches" say nothing we can use.
    for (String key : List.of("compare", "trailing", "units", "axes")) each(all.get(key), (k, v) -> learn(v, Type.FILLER, ""));
    learn(all.get("money").get("words"), Type.FILLER, "");
    learn(all.get("times"), Type.FILLER, "");
    realWords = set(all.get("realWords"));
    known.addAll(realWords);
    each(all.get("numbers"), (key, v) -> remember(key, 1));

    or = set(all.get("or")); and = set(all.get("and")); shades = set(all.get("shades")); negationEnds = set(all.get("negationEnds"));
    proseNegations = set(all.get("proseNegations")); counted = set(all.get("counted")); moneyWords = set(all.get("money").get("words")); thousand = set(all.get("money").get("thousand"));
    nameCues = set(all.get("nameCues")); rangeWords = set(all.get("rangeWords")); times = set(all.get("times"));
    roomMoods = set(all.get("roomMoods")); rooms = set(all.get("rooms"));
    the = set(all.get("articles").get("the")); a = set(all.get("articles").get("a")); notAtEnd = set(all.get("notAtEnd"));
    smallUpTo = all.get("sizes").get("small").get("upTo").asInt();
    mediumUpTo = all.get("sizes").get("medium").get("upTo").asInt();
    cheapUpTo = all.get("money").get("cheap").get("upTo").asLong();
    sign = all.get("money").get("sign").asString();
    listing = all.get("listing");
    questions = all.get("questions");
  }

  /** What a buyer's phrase means, or null. A real word of its own, like "wood", is not read as another one, like "woods". */
  Hit<Meaning> meaning(List<Token> tokens, int at) {
    Hit<Meaning> hit = meanings.at(tokens, at);
    return hit != null && hit.end() == at + 1 && realWords.contains(tokens.get(at).word()) && !meanings.exact.containsKey(tokens.get(at).word()) ? null : hit;
  }

  /** The same for a phrase in an artist's own words, leaving out words that often mean something else, like "rose" or "fall". */
  Hit<Meaning> inProse(List<Token> tokens, int at) {
    Hit<Meaning> hit = prose.at(tokens, at);
    String word = tokens.get(at).word();
    return hit != null && hit.end() == at + 1 && (notInProse.contains(word) || realWords.contains(word) && !prose.exact.containsKey(word)) ? null : hit;
  }

  /** True when an artist said the opposite, as in "never calm": one of the three words before, in the same sentence. */
  boolean denied(List<Token> tokens, int at) {
    for (int i = at - 1; i >= 0 && i >= at - 3 && !tokens.get(i).is(Words.STOP); i--) if (proseNegations.contains(tokens.get(i).word())) return true;
    return false;
  }

  boolean knows(String word) { return known.contains(word) || known.contains(Words.stem(word)) || meanings.has(word); }

  String size(int width, int height) {
    int longest = Math.max(width, height);
    return longest <= smallUpTo ? "small" : longest <= mediumUpTo ? "medium" : "large";
  }

  /** "the sea", "a fox", or the words as they are. */
  String withArticle(String words) {
    String t = Words.small(words);
    return the.contains(t) ? "the " + t : a.contains(t) ? ("aeiou".indexOf(t.charAt(0)) >= 0 ? "an " : "a ") + t : t;
  }

  String money(long cents) {
    String whole = String.valueOf(cents / 100);
    StringBuilder out = new StringBuilder(sign);
    for (int i = 0; i < whole.length(); i++) {
      if (i > 0 && (whole.length() - i) % 3 == 0) out.append(',');
      out.append(whole.charAt(i));
    }
    long rest = cents % 100;
    return out.append(rest == 0 ? "" : "." + rest / 10 + rest % 10).toString();
  }

  private void learn(JsonNode phrases, Type type, String value) {
    for (JsonNode p : phrases) {
      meanings.add(p.asString(), new Meaning(type, value));
      remember(p.asString(), type == Type.FILLER ? 2 : 0);
    }
  }

  private void remember(String phrase, int use) {
    for (String word : phrase.split(" ")) {
      known.add(word);
      if (word.length() >= 4) spellings.computeIfAbsent(word.charAt(0), c -> new HashMap<>()).merge(word, use, Math::min);
    }
  }

  static List<String> strings(JsonNode list) {
    List<String> all = new ArrayList<>();
    for (JsonNode v : list) all.add(v.asString());
    return all;
  }

  static Set<String> set(JsonNode list) { return new HashSet<>(strings(list)); }

  static void each(JsonNode object, java.util.function.BiConsumer<String, JsonNode> use) { for (var e : object.properties()) use.accept(e.getKey(), e.getValue()); }
}
