package com.vinaykumarpatnaik.shops.search;

import com.vinaykumarpatnaik.shops.search.Lexicon.Type;
import com.vinaykumarpatnaik.shops.search.Words.Token;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/** All the works on sale, with everything the {@link Reader} needs to know about them: which words mean something here. */
final class Shop {
  private static final Lexicon LEX = Lexicon.IT;

  final List<Shelf> shelves = new ArrayList<>();
  final Map<String, String> artists = new HashMap<>();
  private final Set<String> keys = new HashSet<>(), feelings = new HashSet<>(), colors = new HashSet<>(), mediums = new HashSet<>(), words = new HashSet<>();
  /** Artist names and titles by their first word. A title keeps its words, a name its artist. */
  private final Map<String, List<Name>> names = new HashMap<>(), titles = new HashMap<>();
  private final Map<String, Set<String>> nameWords = new HashMap<>();
  private final Map<Character, Set<String>> spellings = new HashMap<>();

  /** Each title as an artist wrote it, by its folded words. */
  final Map<String, String> titleAs = new HashMap<>();

  record Name(List<String> words, String value) {}

  Shop(List<Item> items) {
    for (Item item : items) {
      Shelf s = new Shelf(item);
      shelves.add(s);
      feelings.addAll(s.feelings);
      colors.addAll(s.colors);
      keys.addAll(s.subjects.keySet()); keys.addAll(s.titled); keys.addAll(s.madeWith); keys.addAll(s.wrote.keySet());
      mediums.addAll(s.madeWith);
      List<String> title = wordsOf(item.title());
      if (!title.isEmpty() && titleAs.putIfAbsent(s.title, item.title()) == null) titles.computeIfAbsent(title.getFirst(), k -> new ArrayList<>()).add(new Name(title, s.title));
      title.forEach(this::learn);
      item.subjects().forEach(x -> wordsOf(x).forEach(this::learn));
      wordsOf(item.medium()).forEach(this::learn);
      if (artists.putIfAbsent(item.artistId(), item.artistName()) == null) {
        List<String> name = wordsOf(item.artistName());
        if (!name.isEmpty()) names.computeIfAbsent(name.getFirst(), k -> new ArrayList<>()).add(new Name(name, item.artistId()));
        for (String word : name) { nameWords.computeIfAbsent(word, k -> new TreeSet<>()).add(item.artistId()); learn(word); }
      }
    }
  }

  private void learn(String word) {
    words.add(word);
    if (word.length() >= 4 && !LEX.knows(word)) spellings.computeIfAbsent(word.charAt(0), k -> new HashSet<>()).add(word);
  }

  private static List<String> wordsOf(String text) { return Words.split(text).stream().map(Token::word).filter(w -> !w.isEmpty()).toList(); }

  /** Whether any work here could meet it. What nothing meets is left out of the search instead of emptying it. */
  boolean has(Type type, String value) {
    return switch (type) {
      case FEELING -> feelings.contains(value) || keys.contains("feeling:" + value);
      case COLOR -> colors.contains(value);
      case TECHNIQUE -> mediums.contains(value);
      default -> keys.contains(value) || LEX.wider.getOrDefault(value, List.of()).stream().anyMatch(keys::contains);
    };
  }

  /** The longest title that starts here: two words or more, or the whole search. Null when there is none. */
  Lexicon.Hit<String> title(List<Token> tokens, int at) {
    Lexicon.Hit<String> best = null;
    for (Name title : titles.getOrDefault(tokens.get(at).word(), List.of())) {
      int end = endOf(title.words(), tokens, at);
      if (end < 0 || best != null && end <= best.end()) continue;
      boolean whole = at == 0 && end == tokens.size(), says = title.words().stream().anyMatch(w -> !LEX.meanings.has(w) || LEX.meanings.at(List.of(new Token(Words.WORD, w, 0, 0)), 0).value().type() != Type.FILLER);
      if (whole || title.words().size() > 1 && says) best = new Lexicon.Hit<>(title.value(), end);
    }
    return best;
  }

  /** The artists a name could mean: a full name anywhere, or part of one when the word means nothing else or follows "by". */
  Lexicon.Hit<Set<String>> artist(List<Token> tokens, int at) {
    Lexicon.Hit<Set<String>> full = null;
    for (Name name : names.getOrDefault(tokens.get(at).word(), List.of())) {
      int end = endOf(name.words(), tokens, at);
      if (end < 0 || full != null && end < full.end()) continue;
      Set<String> same = full != null && end == full.end() ? full.value() : new TreeSet<>();
      same.add(name.value());
      full = new Lexicon.Hit<>(same, end);
    }
    if (full != null) return full;
    Set<String> some = nameWords.get(tokens.get(at).word());
    boolean cue = at > 0 && LEX.nameCues.contains(tokens.get(at - 1).word());
    if (some == null || !cue && LEX.knows(tokens.get(at).word())) return null;
    Set<String> left = new TreeSet<>(some);
    int end = at + 1;
    for (; end < tokens.size() && nameWords.containsKey(tokens.get(end).word()); end++) {
      Set<String> both = new TreeSet<>(left);
      both.retainAll(nameWords.get(tokens.get(end).word()));
      if (both.isEmpty()) break;
      left = both;
    }
    return new Lexicon.Hit<>(left, end);
  }

  /** Where the words end when they all follow one another here, passing over commas; -1 when they don't. */
  private static int endOf(List<String> words, List<Token> tokens, int at) {
    int i = at;
    for (int w = 0; w < words.size(); w++, i++) {
      while (w > 0 && i < tokens.size() && tokens.get(i).is(Words.COMMA)) i++;
      if (i >= tokens.size() || !tokens.get(i).word().equals(words.get(w))) return -1;
    }
    return i;
  }

  /**
   * Puts one slip of the keys right, or two in a word of eight letters or more. Words we know stay as they are.
   * The first letter must be right, or swapped with the second. In a four-letter word a changed letter is not a slip: "wife" is not "wide".
   */
  String spelled(String word) {
    int n = word.length();
    if (n < 4 || n > 24 || LEX.knows(word) || words.contains(word) || keys.contains(Words.stem(word))) return word;
    Guess best = null;
    int most = n >= 8 ? 2 : 1;
    for (char first : word.charAt(0) == word.charAt(1) ? new char[] {word.charAt(0)} : new char[] {word.charAt(0), word.charAt(1)}) {
      for (var e : LEX.spellings.getOrDefault(first, Map.of()).entrySet()) best = closer(best, word, e.getKey(), e.getValue(), most);
      for (String other : spellings.getOrDefault(first, Set.of())) best = closer(best, word, other, 1, most);
    }
    return best == null ? word : best.word();
  }

  private record Guess(String word, int slips, boolean keepsLetters, int use) {}
  /** Fewest slips, then no typed letter lost, then the more useful word, then code units. */
  private static final Comparator<Guess> CLOSER = Comparator.comparingInt(Guess::slips).thenComparing(g -> !g.keepsLetters()).thenComparingInt(Guess::use).thenComparing(Guess::word);

  private static Guess closer(Guess best, String word, String other, int use, int most) {
    int slips = slip(word, other, best == null ? most : best.slips());
    if (slips == 9) return best;
    Guess guess = new Guess(other, slips, Words.keepsLetters(word, other), use);
    return best == null || CLOSER.compare(guess, best) < 0 ? guess : best;
  }

  private static int slip(String word, String other, int most) {
    if (word.charAt(0) != other.charAt(0) && word.charAt(0) != other.charAt(1) || word.charAt(0) != other.charAt(0) && word.charAt(1) != other.charAt(0)) return 9;
    int slips = Words.slips(word, other, most);
    if (word.length() != 4 || other.length() != 4 || slips != 1) return slips;
    int different = 0;
    for (int i = 0; i < 4; i++) if (word.charAt(i) != other.charAt(i)) different++;
    return different == 1 ? 9 : slips;
  }
}
