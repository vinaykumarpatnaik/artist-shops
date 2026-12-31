package com.vinaykumarpatnaik.shops.search;

import com.vinaykumarpatnaik.shops.search.Lexicon.Type;
import com.vinaykumarpatnaik.shops.search.Wish.Soft;
import com.vinaykumarpatnaik.shops.search.Wish.Sort;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** Search by feeling over a snapshot of the live works. Safe to share between threads. */
public final class ArtSearch {
  public static final int PAGE_SIZE = 24;
  private static final Lexicon LEX = Lexicon.IT;

  /** How a work met one thing the buyer asked for. {@code NOT} at all, by its tags, its title, what it is made with, or the artist's words. */
  private enum How { NOT, TAG, TITLE, MEDIUM, WROTE }
  private record Meets(How how, int strength, String key) {}
  private static final Meets NONE = new Meets(How.NOT, 0, "");

  /** @param price the lowest price among the choices that fit */
  private record Match(Shelf shelf, int met, int strength, boolean inStock, long price) {}

  private static final Comparator<Match> NEWEST = Comparator.<Match>comparingLong(m -> -m.shelf().item.publishedAt()).thenComparing(m -> m.shelf().item.id());
  private static final Comparator<Match> SOLD_LAST = Comparator.comparing(m -> !m.inStock());
  private static final Comparator<Match> BEST = Comparator.<Match>comparingInt(m -> -m.met()).thenComparingInt(m -> -m.strength()).thenComparing(SOLD_LAST).thenComparing(NEWEST);

  private final Shop shop;
  private final Map<String, Shelf> byId = new HashMap<>();

  public ArtSearch(List<Item> items) {
    shop = new Shop(items);
    for (Shelf s : shop.shelves) byId.put(s.item.id(), s);
  }

  public Found find(Query query) {
    Pressed pressed = new Pressed(query);
    Wish wish = Reader.read(shop, query.text(), !pressed.feelings.isEmpty());
    List<Match> found = new ArrayList<>();
    for (Shelf s : shop.shelves) {
      Match m = match(s, wish, pressed);
      if (m != null) found.add(m);
    }
    found.sort(switch (query.sort() == null ? "" : query.sort()) {
      case "new" -> NEWEST;
      case "price-up" -> SOLD_LAST.thenComparingLong(Match::price).thenComparing(BEST);
      case "price-down" -> SOLD_LAST.thenComparingLong(m -> -m.price()).thenComparing(BEST);
      default -> BEST;
    });
    int pages = Math.max(1, (found.size() + PAGE_SIZE - 1) / PAGE_SIZE), page = Math.min(Math.max(1, query.page()), pages);
    List<Found.Hit> hits = found.subList((page - 1) * PAGE_SIZE, Math.min(found.size(), page * PAGE_SIZE)).stream()
        .map(m -> new Found.Hit(m.shelf().item.id(), why(m.shelf(), wish, pressed))).toList();
    return new Found(found.size(), page, pages, hits, List.copyOf(wish.understood), List.copyOf(wish.ignored));
  }

  /** The filters a buyer pressed. Anything unknown counts as not pressed. */
  private final class Pressed {
    final Set<String> feelings = new LinkedHashSet<>();
    final String size, kind, color, artist;
    final Wish.Price max;
    final boolean available;

    Pressed(Query q) {
      if (q.feelings() != null) for (String f : q.feelings()) if (f != null && LEX.feelings.containsKey(f)) feelings.add(f);
      size = q.size() != null && LEX.sizes.containsKey(q.size()) ? q.size() : null;
      kind = q.kind() != null && LEX.kinds.containsKey(q.kind()) ? q.kind() : null;
      color = q.color() != null && LEX.colors.containsKey(q.color()) ? q.color() : null;
      artist = q.artistId() != null && shop.artists.containsKey(q.artistId()) ? q.artistId() : null;
      max = q.max() == null || q.max() < 0 ? null : new Wish.Price(q.max(), "up to " + LEX.money(q.max()));
      available = q.available();
    }
  }

  private static Wish.Price top(Wish w, Pressed p) { return w.max == null || p.max != null && p.max.cents() < w.max.cents() ? p.max : w.max; }

  /** Checks every hard limit, then counts what else the work meets. Null when it doesn't belong in the results. */
  private Match match(Shelf s, Wish w, Pressed p) {
    Item item = s.item;
    if (!w.kinds.isEmpty() && !w.kinds.contains(item.kind()) || p.kind != null && !p.kind.equals(item.kind())) return null;
    if (!w.artists.isEmpty() && !w.artists.contains(item.artistId()) || p.artist != null && !p.artist.equals(item.artistId())) return null;
    if (p.color != null && !s.colors.contains(p.color)) return null;
    for (Wish.Not n : w.nots) if (is(s, n)) return null;

    int met = 0, strength = 0;
    if (!p.feelings.isEmpty()) {
      for (String f : p.feelings) if (s.feelings.contains(f)) { met++; strength += 40; }
      if (met == 0) return null;
    }
    int asked = 0;
    for (Soft soft : w.soft) {
      Meets m = meets(s, soft);
      if (m.how() != How.NOT) { asked++; strength += m.strength(); }
    }
    if (asked == 0 && !w.soft.isEmpty()) return null;

    // One choice must fit every limit at once: a small print and a cheap original don't make a small cheap work.
    boolean fits = false, inStock = false;
    long price = Long.MAX_VALUE, soldPrice = Long.MAX_VALUE;
    for (Item.Choice c : item.choices()) {
      if (!allows(c, w, p)) continue;
      fits = true;
      if (c.stock() > 0) { inStock = true; price = Math.min(price, c.price()); } else soldPrice = Math.min(soldPrice, c.price());
    }
    return fits ? new Match(s, met + asked, strength, inStock, inStock ? price : soldPrice) : null;
  }

  private static boolean allows(Item.Choice c, Wish w, Pressed p) {
    Wish.Price max = top(w, p);
    // A price only counts when it can still be paid.
    if (c.stock() <= 0 && (max != null || w.min != null || p.available)) return false;
    if (max != null && c.price() > max.cents() || w.min != null && c.price() < w.min.cents()) return false;
    String size = LEX.size(c.width(), c.height());
    if (!w.sizes.isEmpty() && !w.sizes.contains(size) || p.size != null && !p.size.equals(size)) return false;
    if (!w.shapes.isEmpty() && w.shapes.stream().noneMatch(shape -> Wish.shaped(shape, c.width(), c.height()))) return false;
    for (Wish.Reach r : w.reaches) if (!r.allows(c.width(), c.height())) return false;
    for (Wish.Not n : w.nots) {
      if (n.type() == Type.SIZE && n.value().equals(size) || n.type() == Type.SHAPE && Wish.shaped(n.value(), c.width(), c.height())) return false;
    }
    return true;
  }

  /** Whether the work has what the buyer said no to. An artist's story is not checked, because "no flowers here" also has the word. */
  private static boolean is(Shelf s, Wish.Not n) {
    return switch (n.type()) {
      case FEELING -> s.feelings.contains(n.value());
      case COLOR -> s.colors.contains(n.value());
      case KIND -> s.item.kind().equals(n.value());
      case ARTIST -> s.item.artistId().equals(n.value());
      case SUBJECT -> {
        Meets m = subject(s, n.value());
        yield m.how() != How.NOT && m.how() != How.WROTE;
      }
      default -> false;
    };
  }

  private static Meets meets(Shelf s, Soft soft) {
    String v = soft.value();
    return switch (soft.sort()) {
      case FEELING -> {
        boolean hinted = soft.place() != null;
        if (s.feelings.contains(v)) yield new Meets(How.TAG, hinted ? 20 : 40, v);
        // A room that suggests a feeling, found only in a word of the artist's, is too thin a thread.
        yield !hinted && s.wrote.containsKey("feeling:" + v) ? new Meets(How.WROTE, 15, "feeling:" + v) : NONE;
      }
      case COLOR -> s.colors.contains(v) ? new Meets(How.TAG, 30, v) : NONE;
      case TITLE -> s.title.equals(v) ? new Meets(How.TITLE, 100, v) : NONE;
      case SUBJECT -> subject(s, v);
    };
  }

  /** The strongest way a work shows a subject: its own subjects, its title, what it is made with, then the artist's words. */
  private static Meets subject(Shelf s, String value) {
    List<String> narrower = LEX.wider.getOrDefault(value, List.of());
    String key = key(s.subjects.keySet(), value, narrower);
    if (key != null) return new Meets(How.TAG, 40, key);
    key = key(s.titled, value, narrower);
    if (key != null) return new Meets(How.TITLE, 30, key);
    key = key(s.madeWith, value, List.of());
    if (key != null) return new Meets(How.MEDIUM, 30, key);
    key = key(s.wrote.keySet(), value, narrower);
    return key == null ? NONE : new Meets(How.WROTE, 15, key);
  }

  private static String key(Set<String> has, String value, List<String> narrower) {
    if (has.contains(value)) return value;
    for (String n : narrower) if (has.contains(n)) return n;
    return null;
  }

  /** One short true line, built only from what matched. */
  private String why(Shelf s, Wish w, Pressed p) {
    Set<String> feelings = new LinkedHashSet<>(), colors = new LinkedHashSet<>(), shown = new LinkedHashSet<>(), said = new LinkedHashSet<>(), hints = new LinkedHashSet<>();
    String quote = null;
    boolean titled = false, medium = false;
    for (String f : p.feelings) if (s.feelings.contains(f)) feelings.add(LEX.feelings.get(f).toLowerCase(Locale.ROOT));
    if (p.color != null) colors.add(p.color);
    for (Soft soft : w.soft) {
      Meets m = meets(s, soft);
      switch (m.how()) {
        case NOT -> { }
        case TITLE -> titled = true;
        case MEDIUM -> medium = true;
        case WROTE -> {
          if (quote != null) continue;
          quote = s.quote(s.wrote.get(m.key()));
          if (soft.sort() == Sort.FEELING) feelings.add(LEX.feelings.get(soft.value()).toLowerCase(Locale.ROOT));
        }
        case TAG -> {
          if (soft.sort() == Sort.COLOR) colors.add(LEX.colors.get(soft.value()).toLowerCase(Locale.ROOT));
          else if (soft.sort() == Sort.SUBJECT) { if (LEX.subjectSay.containsKey(m.key())) said.add(LEX.subjectSay.get(m.key())); else shown.add(LEX.withArticle(s.subjects.get(m.key()))); }
          else if (soft.place() == null) feelings.add(LEX.feelings.get(soft.value()).toLowerCase(Locale.ROOT));
          else hints.add(LEX.feelings.get(soft.value()) + ", which suits " + soft.place().say());
        }
      }
    }
    List<String> parts = new ArrayList<>(feelings);
    parts.addAll(colors);
    Item.Choice fit = s.item.choices().stream().filter(c -> allows(c, w, p)).findFirst().orElseThrow();
    if (!w.sizes.isEmpty() || p.size != null) parts.add(LEX.size(fit.width(), fit.height()));
    for (String shape : w.shapes) if (Wish.shaped(shape, fit.width(), fit.height())) parts.add(shape);
    parts.addAll(said);
    List<String> about = new ArrayList<>();
    if (medium) about.add("in " + Words.small(s.item.medium()));
    if (!shown.isEmpty()) about.add("with " + Words.list(new ArrayList<>(shown)));
    if (titled) about.add("called \"" + s.item.title() + "\"");
    if (!w.artists.isEmpty() || p.artist != null) about.add("by " + s.item.artistName());
    // "a painting with boats by Ines", but "with boats, and under $50" when no kind was asked for.
    if (w.kinds.isEmpty() && p.kind == null) parts.addAll(about);
    else { about.addFirst(LEX.kindSay.get(s.item.kind())); parts.add(String.join(" ", about)); }
    for (Wish.Reach r : w.reaches) parts.add(r.say());
    Wish.Price max = top(w, p);
    if (w.min != null) parts.add(w.min.say());
    if (max != null && !(w.min != null && w.min.say().equals(max.say()))) parts.add(max.say());

    List<String> sentences = new ArrayList<>(hints);
    // What the buyer said no to is only worth saying when nothing else is.
    if (parts.isEmpty() && hints.isEmpty() && quote == null) for (Wish.Not n : w.nots) parts.add(n.say());
    if (!parts.isEmpty()) sentences.add(Words.capital(Words.list(parts)));
    if (quote != null) sentences.add("The artist wrote \"" + quote + "\"");
    return String.join(". ", sentences);
  }

  /** Other works that feel like this one, closest first. */
  public List<String> alike(String id, int count) {
    Shelf one = byId.get(id);
    if (one == null || count <= 0) return List.of();
    List<Match> close = new ArrayList<>();
    for (Shelf s : shop.shelves) {
      int score = 4 * shared(one.feelings, s.feelings) + 3 * shared(one.subjects.keySet(), s.subjects.keySet()) + 2 * shared(one.colors, s.colors);
      if (s != one && score > 0) close.add(new Match(s, score, 0, s.inStock, 0));
    }
    close.sort(BEST);
    // At most two works by one artist, so a prolific one doesn't fill the row. The rest only fill what stays empty.
    Map<String, Integer> each = new HashMap<>();
    List<String> first = new ArrayList<>(), rest = new ArrayList<>();
    for (Match m : close) (each.merge(m.shelf().item.artistId(), 1, Integer::sum) <= 2 ? first : rest).add(m.shelf().item.id());
    first.addAll(rest);
    return List.copyOf(first.subList(0, Math.min(count, first.size())));
  }

  private static int shared(Set<String> a, Set<String> b) {
    int n = 0;
    for (String x : a) if (b.contains(x)) n++;
    return n;
  }
}
