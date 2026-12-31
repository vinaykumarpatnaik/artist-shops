package com.vinaykumarpatnaik.shops.search;

import com.vinaykumarpatnaik.shops.search.Found.Part;
import com.vinaykumarpatnaik.shops.search.Lexicon.Hit;
import com.vinaykumarpatnaik.shops.search.Lexicon.Type;
import com.vinaykumarpatnaik.shops.search.Wish.Not;
import com.vinaykumarpatnaik.shops.search.Wish.Price;
import com.vinaykumarpatnaik.shops.search.Wish.Reach;
import com.vinaykumarpatnaik.shops.search.Wish.Soft;
import com.vinaykumarpatnaik.shops.search.Wish.Sort;
import com.vinaykumarpatnaik.shops.search.Words.Token;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Reads a buyer's words from left to right, longest known phrase first. The steps are in contract/SEARCH.md. */
final class Reader {
  static final int MOST_TEXT = 200;
  /** How many small words may stand between "no" and the thing it is about. */
  private static final int NOT_REACH = 4;
  private static final Lexicon LEX = Lexicon.IT;

  /** A phrase with a meaning. {@code own} marks a word that only this shop's works gave a meaning. */
  private record Term(Type type, String value, int start, int end, boolean own) {}
  /** Something understood or left out, with the word it starts at, so the answer keeps the buyer's order. */
  private record At<T>(int start, T value) {}
  private record Hint(int start, int end, Lexicon.Place place) {}

  private final Shop shop;
  private final String text;
  private final List<Token> t;
  private final boolean[] inTitle;
  private final Wish wish = new Wish();
  private final List<At<Part>> parts = new ArrayList<>();
  private final List<At<String>> left = new ArrayList<>();
  private final List<Hint> hints = new ArrayList<>();
  private int cheapStart = -1, cheapEnd;
  /** The word that says "no", while it still waits for what it is about; -1 otherwise. */
  private int not = -1, notSkipped;

  private Reader(Shop shop, String text) {
    this.shop = shop;
    this.text = text;
    t = Words.split(text).stream().map(k -> k.is(Words.WORD) ? new Token(k.sort(), shop.spelled(k.word()), k.start(), k.end()) : k).toList();
    inTitle = new boolean[t.size()];
  }

  /** @param feelingPressed a pressed feeling is as good as a typed one, so rooms suggest nothing then */
  static Wish read(Shop shop, String text, boolean feelingPressed) {
    Reader r = new Reader(shop, Words.cut(text == null ? "" : text, MOST_TEXT));
    r.titles();
    for (int i = 0; i < r.t.size(); ) i = r.step(i);
    if (feelingPressed) r.hints.clear();
    r.finish();
    return r.wish;
  }

  /** Words inside a title can only help the ranking: "Small Harbor" must not hide a large work of that name. */
  private void titles() {
    for (int i = 0; i < t.size(); ) {
      Hit<String> title = t.get(i).word().isEmpty() ? null : shop.title(t, i);
      if (title == null) { i++; continue; }
      if (addSoft(new Soft(Sort.TITLE, title.value(), null))) understood("subject", title.value(), "\"" + shop.titleAs.get(title.value()) + "\"", i, title.end());
      for (; i < title.end(); i++) inTitle[i] = true;
    }
  }

  /** Reads what starts at word {@code i} and answers where to go on. */
  private int step(int i) {
    Token k = t.get(i);
    if (k.is(Words.COMMA) || k.is(Words.STOP)) { not = -1; return i + 1; }
    if (!inTitle[i]) {
      if (k.is(Words.WORD)) {
        Hit<Set<String>> artist = shop.artist(t, i);
        if (artist != null) { artists(artist.value(), i, artist.end()); not = -1; return artist.end(); }
      }
      Amount amount = Amount.at(t, i);
      if (amount != null) { amount(amount, i); not = -1; return amount.end(); }
    }
    if (k.is(Words.NUMBER)) {
      if (!inTitle[i] && !(i + 1 < t.size() && LEX.counted.contains(t.get(i + 1).word()))) leaveOut(i, i + 1);
      return i + 1;
    }
    if (!k.is(Words.WORD)) return i + 1;

    Hit<Lexicon.Meaning> hit = LEX.meaning(t, i);
    Type type = hit == null ? null : hit.value().type();
    if (type == Type.HEDGE) {
      Term next = term(hit.end());
      if (next != null && (next.type() == Type.FEELING || next.type() == Type.COLOR)) return hit.end();
    }
    if (aboutTheRoom(i)) { not = -1; return i + 1; }
    Term term = term(i);
    if (term != null) {
      if (not < 0) { yes(term); return term.end(); }
      no(term, not);
      not = -1;
      return more(term);
    }
    if (type == Type.NEGATION) { if (!inTitle[i]) { not = i; notSkipped = 0; } return hit.end(); }
    if (type == Type.PLACE) { if (not < 0 && !inTitle[i]) hints.add(new Hint(i, hit.end(), LEX.places.get(Integer.parseInt(hit.value().value())))); not = -1; return hit.end(); }
    if (type == Type.CHEAP) { if (not < 0 && !inTitle[i] && cheapStart < 0) { cheapStart = i; cheapEnd = hit.end(); } not = -1; return hit.end(); }
    if (type != null) {
      if (LEX.negationEnds.contains(k.word()) || ++notSkipped > NOT_REACH) not = -1;
      return type == Type.HEDGE ? i + 1 : hit.end();
    }
    not = -1;
    if (k.word().length() > 1 && !inTitle[i]) leaveOut(i, i + 1);
    return i + 1;
  }

  /** "A gloomy hallway" is what they have, not what they want. */
  private boolean aboutTheRoom(int i) {
    if (!LEX.roomMoods.contains(t.get(i).word()) || i + 1 >= t.size() || !t.get(i + 1).is(Words.WORD)) return false;
    Hit<Lexicon.Meaning> next = LEX.meaning(t, i + 1);
    return LEX.rooms.contains(t.get(i + 1).word()) || next != null && next.value().type() == Type.PLACE;
  }

  /** What the phrase at {@code i} asks for, or null. A shade belongs to its color: "dark blue" is not moody. */
  private Term term(int i) {
    if (i >= t.size() || !t.get(i).is(Words.WORD)) return null;
    int j = i;
    while (j < t.size() && LEX.shades.contains(t.get(j).word())) j++;
    if (j > i && j < t.size() && t.get(j).is(Words.WORD)) {
      Hit<Lexicon.Meaning> color = LEX.meaning(t, j);
      if (color != null && color.value().type() == Type.COLOR) return new Term(Type.COLOR, color.value().value(), i, color.end(), false);
    }
    Hit<Lexicon.Meaning> hit = LEX.meaning(t, i);
    if (hit == null) {
      String key = Words.stem(t.get(i).word());
      return !inTitle[i] && shop.has(Type.SUBJECT, key) ? new Term(Type.SUBJECT, key, i, i + 1, true) : null;
    }
    return switch (hit.value().type()) {
      case FEELING, COLOR, KIND, TECHNIQUE, SIZE, SHAPE, SUBJECT -> new Term(hit.value().type(), hit.value().value(), i, hit.end(), false);
      default -> null;
    };
  }

  private void yes(Term term) {
    String value = term.value();
    // A technique that some work here uses is ranked by. Otherwise it still says what kind of work is meant.
    boolean made = term.type() == Type.TECHNIQUE && shop.has(Type.TECHNIQUE, value);
    switch (term.type()) {
      case FEELING -> soft(Sort.FEELING, "feeling", LEX.feelings.get(value), term);
      case COLOR -> soft(Sort.COLOR, "color", LEX.colors.get(value), term);
      case SUBJECT -> soft(Sort.SUBJECT, "subject", label(term), term);
      case TECHNIQUE -> { if (made) soft(Sort.SUBJECT, "subject", Words.capital(value), term); else kind(LEX.techniques.get(value), term); }
      case KIND -> kind(value, term);
      case SIZE -> { if (!inTitle[term.start()] && wish.sizes.add(value)) understood("size", value, LEX.sizes.get(value), term.start(), term.end()); }
      default -> { if (!inTitle[term.start()] && wish.shapes.add(value)) understood("size", value, LEX.shapes.get(value), term.start(), term.end()); }
    }
  }

  private void kind(String kind, Term term) {
    if (!inTitle[term.start()] && wish.kinds.add(kind)) understood("kind", kind, LEX.kinds.get(kind), term.start(), term.end());
  }

  private void soft(Sort sort, String type, String label, Term term) {
    if (!shop.has(term.type(), term.value())) leaveOut(term.start(), term.end());
    else if (addSoft(new Soft(sort, term.value(), null))) understood(type, term.value(), label, term.start(), term.end());
  }

  private boolean addSoft(Soft s) {
    for (Soft other : wish.soft) if (other.sort() == s.sort() && other.value().equals(s.value())) return false;
    return wish.soft.add(s);
  }

  /** @param from the word that says no, or the first word of the term itself in a list like "no red, pink or orange" */
  private void no(Term term, int from) {
    String label = label(term).toLowerCase(Locale.ROOT), value = term.value();
    Type type = term.type() == Type.TECHNIQUE ? Type.SUBJECT : term.type();
    String say = switch (type) {
      case COLOR, SUBJECT -> "no " + label;
      case KIND -> "not " + LEX.kindSay.get(value);
      default -> "not " + label;
    };
    deny(new Not(type, value, say), from, term.end());
  }

  private void deny(Not n, int from, int end) {
    for (Not other : wish.nots) if (other.type() == n.type() && other.value().equals(n.value())) return;
    wish.nots.add(n);
    understood("not", n.type().name().toLowerCase(Locale.ROOT) + ":" + n.value(), Words.capital(n.say()), from, end);
  }

  /**
   * "No" also covers what "or" joins to it, commas before that "or" included. "And" carries on for things ("no cats and dogs")
   * but not for feelings, because "not dark and calm" asks for calm. Answers the word to go on from.
   */
  private int more(Term first) {
    int i = first.end(), done = i;
    List<Term> waiting = new ArrayList<>();
    while (i < t.size()) {
      boolean comma = t.get(i).is(Words.COMMA);
      if (comma) i++;
      String word = i < t.size() ? t.get(i).word() : "";
      boolean or = LEX.or.contains(word), and = LEX.and.contains(word);
      if (or || and) i++;
      if (!comma && !or && !and) break;
      while (i < t.size() && !LEX.or.contains(t.get(i).word()) && !LEX.and.contains(t.get(i).word()) && isFiller(i)) i++;
      Term next = term(i);
      if (next == null || next.type() != first.type() || inTitle[i]) break;
      waiting.add(next);
      i = next.end();
      if (or || and && (next.type() != Type.FEELING || next.value().equals(first.value()))) {
        for (Term w : waiting) no(w, w.start());
        waiting.clear();
        done = i;
      } else if (and) break;
    }
    return done;
  }

  private boolean isFiller(int i) {
    Hit<Lexicon.Meaning> hit = t.get(i).is(Words.WORD) ? LEX.meaning(t, i) : null;
    return hit != null && hit.value().type() == Type.FILLER && !LEX.negationEnds.contains(t.get(i).word());
  }

  private String label(Term term) {
    return switch (term.type()) {
      case FEELING -> LEX.feelings.get(term.value());
      case COLOR -> LEX.colors.get(term.value());
      case KIND -> LEX.kinds.get(term.value());
      case SIZE -> LEX.sizes.get(term.value());
      case SHAPE -> LEX.shapes.get(term.value());
      default -> Words.capital(term.own() ? t.get(term.start()).word() : term.value());
    };
  }

  private void artists(Set<String> ids, int start, int end) {
    for (String id : ids) {
      if (not >= 0) deny(new Not(Type.ARTIST, id, "not by " + shop.artists.get(id)), not, end);
      else if (wish.artists.add(id)) understood("artist", id, shop.artists.get(id), start, end);
    }
  }

  private void amount(Amount a, int start) {
    String how = not < 0 ? a.how() : switch (a.how()) { case "below" -> "from"; case "upTo" -> "above"; case "above" -> "upTo"; case "from" -> "below"; default -> a.how(); };
    int from = not < 0 ? start : not;
    if (a.unit() == null) price(how, a.first(), a.second(), from, a.end());
    else if (a.frame() != null) frame(how, a, from);
    else length(how, a, from);
  }

  private void price(String how, long cents, long most, int from, int end) {
    String sum = LEX.money(cents);
    switch (how) {
      case "below" -> atMost(Math.max(0, cents - 1), "under " + sum, "Under " + sum, from, end);
      case "above" -> atLeast(cents + 1, "over " + sum, "Over " + sum, from, end);
      case "from" -> atLeast(cents, sum + " or more", sum + " or more", from, end);
      case "around" -> range(near(cents, 80), near(cents, 120), "around " + sum, from, end);
      case "between" -> range(cents, most, "between " + sum + " and " + LEX.money(most), from, end);
      default -> atMost(cents, "up to " + sum, "Up to " + sum, from, end);
    }
  }

  private void range(long low, long high, String say, int from, int end) {
    atLeast(low, say, "From " + LEX.money(low), from, end);
    atMost(high, say, "Up to " + LEX.money(high), from, end);
  }

  private void atMost(long cents, String say, String label, int from, int end) { wish.atMost(new Price(cents, say)); understood("max", String.valueOf(cents), label, from, end); }

  private void atLeast(long cents, String say, String label, int from, int end) { wish.atLeast(new Price(cents, say)); understood("min", String.valueOf(cents), label, from, end); }

  private void frame(String how, Amount a, int from) {
    boolean over = how.equals("from") || how.equals("above");
    long w = Words.millimeters(a.first(), a.unit()), h = Words.millimeters(a.second(), a.unit());
    reach(over ? "over" : "fit", w, h, (over ? "at least " : "within ") + a.frame(), (over ? "over:" : "fit:") + w + "x" + h, from, a.end());
  }

  private void length(String how, Amount a, int from) {
    long mm = Words.millimeters(a.first(), a.unit()), low = 0, high = 0;
    String say = Words.number(a.first()) + " " + a.unit();
    switch (how) {
      case "above", "from" -> { low = mm; say = "at least " + say; }
      case "around" -> { low = near(mm, 80); high = near(mm, 120); say = "around " + say; }
      case "between" -> { low = mm; high = Words.millimeters(a.second(), a.unit()); say = "between " + Words.number(a.first()) + " and " + Words.number(a.second()) + " " + a.unit(); }
      default -> { high = mm; say = "up to " + say; }
    }
    say += a.axis().equals("width") ? " wide" : a.axis().equals("height") ? " tall" : "";
    reach(a.axis(), low, high, say, a.axis() + ":" + (low == 0 ? "" : low) + "-" + (high == 0 ? "" : high), from, a.end());
  }

  private void reach(String axis, long low, long high, String say, String value, int from, int end) {
    wish.reaches.add(new Reach(axis, low, high, say));
    understood("size", value, Words.capital(say), from, end);
  }

  private static long near(long value, int percent) { return (value * percent + 50) / 100; }

  private void finish() {
    // "Cheap" only speaks when the buyer gave no top price of their own.
    if (cheapStart >= 0 && wish.max == null) price("upTo", LEX.cheapUpTo, 0, cheapStart, cheapEnd);
    // A yes beats a no about the same thing: "moody but not dark" wants moody.
    wish.nots.removeIf(n -> switch (n.type()) {
      case FEELING -> wants(Sort.FEELING, n.value());
      case COLOR -> wants(Sort.COLOR, n.value());
      case SUBJECT -> wants(Sort.SUBJECT, n.value());
      case KIND -> wish.kinds.contains(n.value());
      case SIZE -> wish.sizes.contains(n.value());
      case SHAPE -> wish.shapes.contains(n.value());
      default -> wish.artists.contains(n.value());
    });
    Set<String> kept = new HashSet<>();
    for (Not n : wish.nots) kept.add(n.type().name().toLowerCase(Locale.ROOT) + ":" + n.value());
    parts.removeIf(p -> p.value().type().equals("not") && !kept.contains(p.value().value()));
    // A room or an occasion suggests a feeling only when the buyer named none.
    if (wish.soft.stream().noneMatch(s -> s.sort() == Sort.FEELING)) {
      for (Hint h : hints) {
        String feeling = h.place().feeling();
        if (kept.contains("feeling:" + feeling)) continue;
        if (!shop.has(Type.FEELING, feeling)) leaveOut(h.start(), h.end());
        else if (addSoft(new Soft(Sort.FEELING, feeling, h.place()))) understood("feeling", feeling, LEX.feelings.get(feeling), h.start(), h.end());
      }
    }
    parts.sort(Comparator.comparingInt(At::start));
    left.sort(Comparator.comparingInt(At::start));
    parts.forEach(p -> wish.understood.add(p.value()));
    Set<String> said = new HashSet<>();
    left.forEach(w -> { if (said.add(Words.fold(w.value()))) wish.ignored.add(w.value()); });
  }

  private boolean wants(Sort sort, String value) { return wish.soft.stream().anyMatch(s -> s.sort() == sort && s.value().equals(value)); }

  private void understood(String type, String value, String label, int start, int end) { parts.add(new At<>(start, new Part(type, value, label, said(start, end)))); }

  private void leaveOut(int start, int end) { left.add(new At<>(start, said(start, end))); }

  private String said(int start, int end) { return text.substring(t.get(start).start(), t.get(end - 1).end()); }
}
