package com.vinaykumarpatnaik.shops.search;

import com.vinaykumarpatnaik.shops.search.Lexicon.Phrases;
import com.vinaykumarpatnaik.shops.search.Lexicon.Type;
import com.vinaykumarpatnaik.shops.search.Words.Token;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Turns an artist's own words into a first draft of a listing. It only uses what they said, and asks about the rest. */
public final class ListingHelp {
  /**
   * @param work the fields the words gave, with the names of the Work shape. A choice has no sku yet, and leaves out what wasn't said
   * @param from for each field, the exact words it came from. A list also has each entry on its own, like {@code choices.0} or {@code feelings.calm}
   */
  public record Draft(Map<String, Object> work, Map<String, String> from, List<Question> missing) {}
  public record Question(String field, String question) {}

  /** Longer texts are cut here. Everything below reads the words once and looks only a few words ahead, so time grows with the length and no faster. */
  static final int MOST_TEXT = 4000;
  private static final int LONGEST_TITLE = 80, MOST_FEELINGS = 3, MOST_COLORS = 4, MOST_SUBJECTS = 6;

  private static final Lexicon LEX = Lexicon.IT;
  private static final Phrases<String> TITLE = phrases("titleWords"), TITLE_SURE = phrases("titleSure"), TITLE_OBJECT = phrases("titleObjects"), EDITION_OF = phrases("editionOf"),
      COPIES = phrases("copies"), NOT_FOR_SALE = phrases("notForSale"), PRICE = phrases("priceWords"), NOT_PRICE = phrases("notPrice"), VERBS = new Phrases<>();
  private static final Set<String> TITLE_SUBJECTS = set("titleSubjects"), TITLE_SKIPS = set("titleSkips"), TITLE_JOINS = set("titleJoins"), TITLE_STOPS = set("titleStops"), SPEECH = set("speech"),
      NOT_NOUNS = set("notNouns"), KIND_WORDS = set("kindWords"), SOLO = set("soloMediums"), SURFACES = set("surfaces"), ON = set("on"), PRINT = set("print"), ORIGINAL = set("original"),
      LEFT = set("left"), NOT_SIZE = set("notSize"), BETWEEN_PRICE = set("betweenPrice"), YEAR_WORDS = set("yearWords"), SQUARE = set("square");
  static { Lexicon.each(LEX.listing.get("verbs"), (kind, words) -> VERBS.addAll(words, kind)); }

  /** A run of words, by number: from {@code start} up to and without {@code end}. */
  private record Span(int start, int end) {
    boolean has(int i) { return i >= start && i < end; }
  }
  private static final Span NOWHERE = new Span(0, 0);

  private static final class Choice {
    long width, height, price = -1, stock = -1, edition = -1;
    String size, label;
    int start = Integer.MAX_VALUE, end;

    void take(int from, int to) { start = Math.min(start, from); end = Math.max(end, to); }
  }

  private final String text;
  private final List<Token> t;
  private final Map<String, Object> work = new LinkedHashMap<>();
  private final Map<String, String> from = new LinkedHashMap<>();
  private final List<Question> missing = new ArrayList<>();
  private Span title = NOWHERE, medium = NOWHERE;
  private String mediumKind, unitAsk;

  private ListingHelp(String text) {
    this.text = text;
    t = Words.split(text);
  }

  public static Draft draft(String words) {
    ListingHelp help = new ListingHelp(Words.cut(words == null ? "" : words, MOST_TEXT));
    help.title();
    help.medium();
    help.kind();
    help.year();
    help.sizesAndPrices();
    help.tags();
    String own = tidy(help.text);
    if (!own.isEmpty()) help.work.put("words", own);
    help.ask("alt", "alt");
    return new Draft(help.work, help.from, List.copyOf(help.missing));
  }

  /** The artist's text with stray spaces and empty lines taken out and a capital at the start. Nothing else changes. */
  static String tidy(String text) {
    return Words.capital(text.replace("\r\n", "\n").replace('\r', '\n').replaceAll("[ \\t\\u00A0]+", " ").replaceAll(" ?\\n ?", "\n").replaceAll("\\n{3,}", "\n\n").strip());
  }

  // Title: only when they named the work.

  private void title() {
    for (int i = 0; i < t.size(); i++) {
      if (!isWord(i)) continue;
      var sure = TITLE_SURE.at(t, i);
      var said = sure != null ? sure : TITLE.at(t, i);
      if (said == null) continue;
      int next = said.end();
      var object = TITLE_OBJECT.at(t, next);
      // "My dog is called Biscuit" names the dog, so "called" must be about the work.
      if (sure == null && object == null && !aboutTheWork(i)) continue;
      if (object != null) next = object.end();
      if (next < t.size() && t.get(next).is(Words.STOP) && text.charAt(t.get(next).start()) == ':') next++;
      if (quoted(t.get(next - 1).end()) || named(next)) return;
    }
    for (int at = text.indexOf('"'), q = 0; q < 2; q++, at = text.indexOf('\u201C')) {
      for (; at >= 0; at = text.indexOf(q == 0 ? '"' : '\u201C', at + 1)) {
        // 24" is a size, and what someone said is not a title.
        if (at > 0 && !Character.isWhitespace(text.charAt(at - 1)) && text.charAt(at - 1) != '(') continue;
        if (at + 1 >= text.length() || Words.capital(text.substring(at + 1, at + 2)).equals(text.substring(at + 1, at + 2)) && !SPEECH.contains(wordBefore(at)) && quoted(at)) return;
      }
    }
    ask("title", "title");
  }

  private boolean aboutTheWork(int i) {
    int j = i - 1;
    while (j >= 0 && TITLE_SKIPS.contains(t.get(j).word())) j--;
    if (j < 0 || t.get(j).is(Words.STOP) || t.get(j).is(Words.COMMA) || TITLE_SUBJECTS.contains(t.get(j).word())) return true;
    var hit = LEX.meaning(t, j);
    return hit != null && (hit.value().type() == Type.KIND || hit.value().type() == Type.TECHNIQUE);
  }

  private String wordBefore(int at) {
    // The text is short and this runs once per quote mark, so look back over a few characters only.
    int end = at;
    while (end > 0 && at - end < 3 && !Character.isLetter(text.charAt(end - 1))) end--;
    int start = end;
    while (start > 0 && end - start < 20 && Character.isLetter(text.charAt(start - 1))) start--;
    return Words.fold(text.substring(start, end));
  }

  /** Takes a title in quote marks that opens at or just after place {@code at}. */
  private boolean quoted(int at) {
    while (at < text.length() && (text.charAt(at) == ' ' || text.charAt(at) == ':')) at++;
    if (at >= text.length()) return false;
    char open = text.charAt(at), close = switch (open) { case '"' -> '"'; case '\u201C' -> '\u201D'; case '\'' -> '\''; case '\u2018' -> '\u2019'; default -> 0; };
    if (close == 0) return false;
    for (int end = at + 1; end < text.length() && end - at <= LONGEST_TITLE + 1 && text.charAt(end) != '\n'; end++) {
      // The apostrophe in "Mother's" doesn't close anything.
      if (text.charAt(end) != close || (close == '\'' || close == '\u2019') && end + 1 < text.length() && Character.isLetter(text.charAt(end + 1))) continue;
      String name = text.substring(at + 1, end).strip();
      while (name.endsWith(",") || name.endsWith(".")) name = name.substring(0, name.length() - 1);
      return name.chars().anyMatch(Character::isLetterOrDigit) && setTitle(name, at, end);
    }
    return false;
  }

  /** Takes a title without quote marks: words with capitals and the small words between them, or a few words up to the next mark. */
  private boolean named(int i) {
    if (i >= t.size() || !isWord(i) && !t.get(i).is(Words.NUMBER)) return false;
    boolean capitals = capital(i);
    int end = i;
    for (int j = i; j < t.size() && j - i < 10 && (isWord(j) || t.get(j).is(Words.NUMBER)) && (j == i || near(j)); j++) {
      String w = t.get(j).word();
      if (j > i && (w.equals("i") || !capitals && TITLE_STOPS.contains(w))) break;
      if (capitals && !capital(j) && !t.get(j).is(Words.NUMBER)) { if (TITLE_JOINS.contains(w)) continue; break; }
      end = j + 1;
    }
    if (end == i || !capitals && end - i > 6) return false;
    return setTitle(text.substring(t.get(i).start(), t.get(end - 1).end()), t.get(i).start(), t.get(end - 1).end());
  }

  private boolean setTitle(String name, int start, int end) {
    if (name.length() > LONGEST_TITLE) return false;
    int first = 0, last;
    while (first < t.size() && t.get(first).start() < start) first++;
    for (last = first; last < t.size() && t.get(last).end() <= end; ) last++;
    title = new Span(first, last);
    set("title", name, name);
    return true;
  }

  private boolean capital(int i) { return Character.isUpperCase(text.charAt(t.get(i).start())); }

  /** Whether only a space or a hyphen stands before word {@code i}. */
  private boolean near(int i) { return t.get(i).start() - t.get(i - 1).end() <= 1; }

  // What it is and what it is made with.

  private void medium() {
    for (int i = 0; i < t.size(); i++) {
      if (!isWord(i) || title.has(i)) continue;
      var hit = LEX.meaning(t, i);
      if (hit == null || hit.value().type() != Type.TECHNIQUE) continue;
      String technique = hit.value().value();
      int end = hit.end();
      // "ink and pencil"
      for (int n = 0; n < 3 && end + 1 < t.size() && LEX.and.contains(t.get(end).word()); n++) {
        var other = LEX.meaning(t, end + 1);
        if (other == null || other.value().type() != Type.TECHNIQUE) break;
        end = other.end();
      }
      int rest = end;
      boolean kindSaid = rest < t.size() && KIND_WORDS.contains(t.get(rest).word());
      if (kindSaid) rest++;
      int surface = surface(rest);
      boolean strong = surface > 0, said = strong || kindSaid || SOLO.contains(technique) || i > 0 && t.get(i - 1).word().equals("in");
      if (!said || !strong && !medium.equals(NOWHERE)) continue;
      int last = strong ? surface : end;
      medium = new Span(i, strong ? surface : rest);
      mediumKind = LEX.techniques.get(technique);
      String made = said(i, end) + (strong ? " " + said(rest, last) : "");
      set("medium", Words.capital(made.replaceAll("\\s+", " ")), said(medium.start(), medium.end()));
      if (strong) return;
      i = end - 1;
    }
  }

  /** Where "on recycled cotton paper" ends when it starts at word {@code i}, or 0. */
  private int surface(int i) {
    if (!isWord(i)) return 0;
    boolean on = ON.contains(t.get(i).word());
    if (!on && !SURFACES.contains(t.get(i).word())) return 0;
    int found = 0;
    for (int j = on ? i + 1 : i; j < i + 5 && isWord(j); j++) {
      if (SURFACES.contains(t.get(j).word())) found = j + 1;
      else if (found > 0 || LEX.and.contains(t.get(j).word())) break;
    }
    return found;
  }

  private void kind() {
    String best = null;
    int rank = 9;
    Span where = NOWHERE;
    for (int i = 0; i < t.size() && rank > 1; i++) {
      if (!isWord(i) || title.has(i)) continue;
      String kind = null;
      int r = 9, end = i + 1;
      String w = t.get(i).word(), before = i > 0 ? t.get(i - 1).word() : "";
      var verb = VERBS.at(t, i);
      var hit = LEX.meaning(t, i);
      if (verb != null && !(NOT_NOUNS.contains(before) && !before.equals("i") && !before.equals("we"))) { kind = verb.value(); r = 2; end = verb.end(); }
      else if (hit != null && hit.value().type() == Type.KIND && !NOT_NOUNS.contains(before)) {
        kind = hit.value().value();
        end = hit.end();
        // "Edition of 25 prints" or "also as a print" is a way to buy the work, not what it is.
        boolean offer = kind.equals("print") && (w.endsWith("s") || before.equals("as") || i > 1 && t.get(i - 2).word().equals("as"));
        r = offer ? 4 : w.endsWith("s") || SURFACES.contains(w) ? 3 : 1;
      } else if (hit != null && hit.value().type() == Type.TECHNIQUE && "print".equals(LEX.techniques.get(hit.value().value())) && !NOT_NOUNS.contains(before)) {
        // A linocut is a print, whatever ink and paper it is made with.
        kind = "print";
        end = hit.end();
        r = 2;
      } else if (PRINT.contains(w)) { kind = "print"; r = 4; }
      if (r < rank) { best = kind; rank = r; where = new Span(i, end); }
    }
    if (rank > 2 && mediumKind != null) { best = mediumKind; where = medium; }
    // "$300 for the original, $45 prints" doesn't say what the original is.
    if (rank == 4 && t.stream().anyMatch(k -> ORIGINAL.contains(k.word()))) best = null;
    if (best == null) ask("kind", "kind");
    else set("kind", best, said(where.start(), where.end()));
  }

  private void year() {
    int made = -9;
    for (int i = 0; i < t.size(); i++) {
      if (t.get(i).is(Words.STOP) && text.charAt(t.get(i).start()) != ':') { made = alone(i + 1) ? i : -9; continue; }
      if (YEAR_WORDS.contains(t.get(i).word())) made = i;
      if (title.has(i) || !isYear(i)) continue;
      // "painted in the winter of 2023" or ", 2024." but not "a photo from 1998".
      if (i - made > 6 && !alone(i)) continue;
      set("year", Integer.parseInt(t.get(i).word()), said(i, i + 1));
      return;
    }
  }

  private boolean isYear(int i) {
    if (i >= t.size() || !t.get(i).is(Words.NUMBER)) return false;
    String n = text.substring(t.get(i).start(), t.get(i).end());
    if (n.length() != 4 || !(n.startsWith("19") || n.startsWith("20")) || i > 0 && (t.get(i - 1).is(Words.MONEY) || LEX.times.contains(t.get(i - 1).word()))) return false;
    for (int c = 0; c < 4; c++) if (n.charAt(c) < '0' || n.charAt(c) > '9') return false;
    Amount.Number read = Amount.number(t, i);
    return !(i + 1 < t.size() && LEX.times.contains(t.get(i + 1).word())) && read != null && !read.money() && (read.unit() == null || read.unit().equals("in"));
  }

  /** A year with marks or an end on both sides, as in a caption. */
  private boolean alone(int i) {
    return isYear(i) && (i == 0 || t.get(i - 1).is(Words.STOP) || t.get(i - 1).is(Words.COMMA)) && (i + 1 == t.size() || t.get(i + 1).is(Words.STOP) || t.get(i + 1).is(Words.COMMA));
  }

  // Sizes, prices and ways to buy.

  /** Reads sizes, prices and counts in order. Each belongs to the original until the text turns to prints, and back. */
  private void sizesAndPrices() {
    boolean isPrint = "print".equals(work.get("kind"));
    // For a print, the first size is the work's own and there may be no original to sell.
    boolean onlyPrints = isPrint && t.stream().noneMatch(k -> ORIGINAL.contains(k.word())), print = onlyPrints, gone = false;
    Choice original = new Choice();
    List<Choice> prints = new ArrayList<>();
    String unitElsewhere = unitSaid();
    long width = 0, height = 0;
    Span wide = NOWHERE, high = NOWHERE;

    for (int i = 0; i < t.size(); ) {
      if (title.has(i) || isMark(i)) { i++; continue; }
      String w = t.get(i).word();
      if (NOT_FOR_SALE.at(t, i) != null) gone = true;
      if (!onlyPrints && PRINT.contains(w) && !(isPrint && w.equals("print"))) print = true;
      if (!onlyPrints && ORIGINAL.contains(w)) print = false;

      Count count = count(i, print);
      if (count != null) {
        print = true;
        Choice c = next(prints, count.edition() && !prints.isEmpty() && prints.getLast().edition >= 0);
        // "8 left" of an edition of 25 is what can still be sold.
        if (count.edition()) c.edition = count.number();
        if (!count.edition() || c.stock < 0) c.stock = count.number();
        c.take(i, count.end());
        i = count.end();
        continue;
      }

      Price price = price(i);
      if (price != null) {
        if (price.cents() > 0) {
          Boolean about = printsNext(price.end());
          if (about != null && !onlyPrints) print = about;
          Choice c = print ? next(prints, !prints.isEmpty() && prints.getLast().price >= 0) : original;
          if (c.price < 0) { c.price = price.cents(); c.take(price.start(), price.end()); }
        }
        i = price.end();
        continue;
      }

      Amount a = Amount.at(t, i);
      if (a == null || a.unit() == null) { i = a == null ? i + 1 : a.end(); continue; }
      int start = i;
      i = a.end();
      if (notSize(start) || !a.how().equals("upTo") && !a.how().equals("around")) continue;
      if (a.frame() != null) {
        boolean said = hasUnit(start, a.end());
        String unit = said || unitElsewhere == null ? a.unit() : unitElsewhere, size = unit.equals(a.unit()) ? a.frame() : Words.number(a.first()) + " by " + Words.number(a.second()) + " " + unit;
        long across = Words.millimeters(a.first(), unit), down = Words.millimeters(a.second(), unit);
        if (!sane(across) || !sane(down)) continue;
        if (!said && unitElsewhere == null && unitAsk == null) unitAsk = size;
        Boolean about = printsNext(a.end());
        if (about != null && !onlyPrints) print = about;
        if (print) {
          Choice c = next(prints, !prints.isEmpty() && prints.getLast().size != null);
          c.width = across; c.height = down; c.size = size;
          c.take(start, a.end());
        }
        if ((!print || onlyPrints) && width == 0 && height == 0) { width = across; height = down; wide = high = new Span(start, a.end()); }
      } else if (!print || onlyPrints) {
        long mm = Words.millimeters(a.first(), a.unit());
        boolean square = isWord(i) && SQUARE.contains(t.get(i).word());
        if (!sane(mm)) continue;
        if (square && width == 0 && height == 0) { width = height = mm; wide = high = new Span(start, ++i); }
        else if (a.axis().equals("width") && width == 0) { width = mm; wide = new Span(start, i); }
        else if (a.axis().equals("height") && height == 0) { height = mm; high = new Span(start, i); }
      }
    }

    if (width > 0) set("width", (int) width, said(wide));
    if (height > 0) set("height", (int) height, said(high));
    if (width == 0 || height == 0) ask(width == 0 ? "width" : "height", "size");
    else if (unitAsk != null) missing.add(new Question("width", LEX.questions.get("unit").asString().replace("{size}", unitAsk)));

    List<Choice> all = new ArrayList<>();
    if (original.price >= 0 && !gone) { original.stock = 1; original.width = width; original.height = height; original.label = "Original"; all.add(original); }
    for (Choice c : prints) { c.label = c.size == null ? "Print" : "Print, " + c.size; all.add(c); }
    choices(all);
  }

  private void choices(List<Choice> all) {
    List<Map<String, Object>> list = new ArrayList<>();
    for (Choice c : all) {
      Map<String, Object> one = new LinkedHashMap<>();
      one.put("label", c.label);
      if (c.width > 0) one.put("width", (int) c.width);
      if (c.height > 0) one.put("height", (int) c.height);
      if (c.price >= 0) one.put("price", c.price);
      if (c.stock >= 0) one.put("stock", (int) c.stock);
      one.put("edition", c.edition < 0 ? null : (int) c.edition);
      from.put("choices." + list.size(), said(c.start, c.end));
      list.add(one);
    }
    if (!list.isEmpty()) {
      work.put("choices", list);
      from.put("choices", said(all.stream().mapToInt(c -> c.start).min().orElseThrow(), all.stream().mapToInt(c -> c.end).max().orElseThrow()));
    }
    if (all.isEmpty() || all.stream().anyMatch(c -> c.price < 0)) ask("choices", "price");
    if (all.stream().anyMatch(c -> c.stock < 0)) ask("choices", "stock");
  }

  private static Choice next(List<Choice> prints, boolean taken) {
    if (prints.isEmpty() || taken) prints.add(new Choice());
    return prints.getLast();
  }

  private record Count(long number, boolean edition, int end) {}

  /** "edition of 25", "25 signed prints", or "8 left" once the text is about prints. */
  private Count count(int i, boolean print) {
    var edition = EDITION_OF.at(t, i);
    int at = edition == null ? i : edition.end();
    Amount.Number n = at < t.size() && t.get(at).is(Words.NUMBER) ? Amount.number(t, at) : null;
    if (n == null || n.money() || n.unit() != null || n.value() % 100 != 0 || n.value() <= 0 || n.value() > 1_000_000) return null;
    int end = n.end();
    for (int j = end; j <= end + 1 && isWord(j); j++) {
      var copies = COPIES.at(t, j);
      if (copies != null) return new Count(n.value() / 100, edition != null, copies.end());
    }
    boolean left = print && isWord(end) && LEFT.contains(t.get(end).word());
    return edition != null || left ? new Count(n.value() / 100, edition != null, left ? end + 1 : end) : null;
  }

  /** @param cents 0 when money was named but it isn't a price for this work */
  private record Price(long cents, int start, int end) {}

  private Price price(int i) {
    var said = PRICE.at(t, i);
    int at = said == null ? i : said.end();
    if (said != null && at < t.size() && t.get(at).is(Words.STOP) && text.charAt(t.get(at).start()) == ':') at++;
    if (said != null) {
      Amount.Number bare = Amount.number(t, at);
      if (bare != null && !bare.money() && bare.unit() == null && !(isWord(bare.end()) && LEX.times.contains(t.get(bare.end()).word()))) return new Price(real(bare.value(), i, bare.end()), at, bare.end());
    }
    Amount a = Amount.at(t, at);
    if (a == null || a.unit() != null) return null;
    // "Around $300" and "from $30" are not prices yet, so the price is asked for.
    boolean exact = a.how().equals("upTo") && LEX.compare.at(t, at) == null;
    return new Price(exact ? real(a.first(), i, a.end()) : 0, at, a.end());
  }

  /** What linen, postage or a frame cost is not the price of the work. */
  private long real(long cents, int start, int end) {
    if (cents > 100_000_000L) return 0;
    for (int j = start - 1; j >= 0 && j >= start - 4 && !isMark(j); j--) { var no = isWord(j) ? NOT_PRICE.at(t, j) : null; if (no != null && no.end() <= start) return 0; }
    for (int j = end; j < end + 3 && isWord(j); j++) if (NOT_PRICE.at(t, j) != null) return 0;
    return cents;
  }

  /** Whether the words right after a price or a size name prints (true) or the work itself (false); null when they say neither. */
  private Boolean printsNext(int i) {
    for (int j = i; j < i + 4 && isWord(j); j++) {
      String w = t.get(j).word();
      if (PRINT.contains(w)) return true;
      var hit = LEX.meaning(t, j);
      if (ORIGINAL.contains(w) || hit != null && hit.value().type() == Type.KIND) return false;
      if (!BETWEEN_PRICE.contains(w)) return null;
    }
    return null;
  }

  private boolean notSize(int i) {
    for (int j = i - 1; j >= 0 && j >= i - 3 && !isMark(j); j--) if (NOT_SIZE.contains(t.get(j).word())) return true;
    return false;
  }

  private static boolean sane(long mm) { return mm >= 10 && mm <= 20_000; }

  private boolean hasUnit(int start, int end) {
    for (int j = start; j < end; j++) if (t.get(j).is(Words.NUMBER) && (LEX.papers.containsKey((j > 0 ? t.get(j - 1).word() : "") + t.get(j).word()) || unitAt(j) != null)) return true;
    return false;
  }

  private String unitAt(int i) {
    Amount.Number n = Amount.number(t, i);
    return n == null ? null : n.unit();
  }

  private String unitSaid() {
    for (int j = 0; j < t.size(); j++) if (t.get(j).is(Words.NUMBER) && unitAt(j) != null) return unitAt(j);
    return null;
  }

  // Feelings, colors and subjects they named.

  private void tags() {
    Map<String, String> feelings = new LinkedHashMap<>(), colors = new LinkedHashMap<>(), subjects = new LinkedHashMap<>(), words = new LinkedHashMap<>();
    for (int i = 0; i < t.size(); ) {
      if (!isWord(i) || medium.has(i)) { i++; continue; }
      int start = i;
      while (i + 1 < t.size() && LEX.shades.contains(t.get(i).word()) && isWord(i + 1)) i++;
      var hit = LEX.inProse(t, i);
      if (i > start && (hit == null || hit.value().type() != Type.COLOR)) { i = start; hit = LEX.inProse(t, i); }
      if (hit == null) { i++; continue; }
      String value = hit.value().value(), said = said(start, hit.end());
      if (!LEX.denied(t, start)) switch (hit.value().type()) {
        case FEELING -> { if (!title.has(i) && feelings.size() < MOST_FEELINGS) feelings.putIfAbsent(value, said); }
        case COLOR -> { if (!title.has(i) && colors.size() < MOST_COLORS) colors.putIfAbsent(value, said); }
        case SUBJECT -> { if (subjects.size() < MOST_SUBJECTS && subjects.putIfAbsent(value, said) == null) words.put(Shelf.joined(t, i, hit.end()), said); }
        default -> { }
      }
      i = hit.end();
    }
    list("feelings", feelings);
    list("colors", colors);
    // Their own word for the subject, not ours.
    list("subjects", words);
  }

  private void list(String field, Map<String, String> found) {
    if (found.isEmpty()) return;
    work.put(field, List.copyOf(found.keySet()));
    from.put(field, found.values().iterator().next());
    found.forEach((value, said) -> from.put(field + "." + value, said));
  }

  private boolean isWord(int i) { return i >= 0 && i < t.size() && t.get(i).is(Words.WORD); }
  private boolean isMark(int i) { return t.get(i).is(Words.STOP) || t.get(i).is(Words.COMMA); }
  private String said(Span s) { return said(s.start(), s.end()); }
  private String said(int start, int end) { return text.substring(t.get(start).start(), t.get(end - 1).end()); }
  private void set(String field, Object value, String said) { work.put(field, value); from.put(field, said); }
  private void ask(String field, String question) { missing.add(new Question(field, LEX.questions.get(question).asString())); }

  private static Set<String> set(String key) { return Lexicon.set(LEX.listing.get(key)); }

  private static Phrases<String> phrases(String key) {
    Phrases<String> all = new Phrases<>();
    all.addAll(LEX.listing.get(key), key);
    return all;
  }
}
