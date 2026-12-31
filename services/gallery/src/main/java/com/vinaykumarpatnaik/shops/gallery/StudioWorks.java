package com.vinaykumarpatnaik.shops.gallery;

import java.time.Clock;
import java.time.Year;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.vinaykumarpatnaik.shops.common.Money;
import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.common.Text;

/** Everything an artist can do to their own works. The artist id always comes from the sign-in, never from the request. */
@Service
class StudioWorks {
  static final int MAX_STOCK = 9999;
  private static final int MAX_CHOICES = 20;
  private static final int MAX_SUBJECTS = 12;
  private static final int MAX_LENGTH = 10_000;

  /** What the studio sends. Anything may be missing, so nothing here is trusted until it is checked. */
  record Given(String title, String kind, String medium, Integer year, String words, String image, String alt, Integer width, Integer height,
      List<String> feelings, List<String> colors, List<String> subjects, Integer version, List<GivenChoice> choices) {}

  record GivenChoice(String sku, String label, Integer width, Integer height, Long price, Integer stock, Integer edition) {}

  private final WorkStore works;
  private final Pictures pictures;
  private final Catalog catalog;
  private final JdbcClient db;
  private final Clock clock;

  StudioWorks(WorkStore works, Pictures pictures, Catalog catalog, JdbcClient db, Clock clock) {
    this.works = works;
    this.pictures = pictures;
    this.catalog = catalog;
    this.db = db;
    this.clock = clock;
  }

  Work own(String artistId, String id) {
    if (!Text.isSlug(id)) throw Problem.missing("This work");
    return works.own(artistId, id).orElseThrow(() -> Problem.missing("This work"));
  }

  @Transactional
  Work add(String artistId, Given given) {
    Work w = checked(artistId, "", given, Map.of());
    String id = Ids.claim(Ids.slug(w.title(), 34, "work"), candidate -> works.add(with(w, candidate)));
    for (int i = 0; i < w.choices().size(); i++) addChoice(id, i, w.choices().get(i));
    return own(artistId, id);
  }

  @Transactional
  Work change(String artistId, String id, Given given) {
    checkVersion(artistId, id, given.version());
    boolean live = own(artistId, id).state().equals("live");
    Map<String, Work.Choice> had = works.lockChoices(id);
    Work w = checked(artistId, id, given, had);
    if (live) checkReady(w);

    Set<String> kept = new HashSet<>();
    w.choices().forEach(c -> kept.add(c.sku()));
    for (Work.Choice c : had.values()) {
      if (kept.contains(c.sku())) continue;
      if (works.ordered(c.sku())) {
        throw Problem.conflict("ordered", "\u201c" + c.label() + "\u201d has been ordered, so it can't be removed. Keep it and set its stock to 0 instead.");
      }
      works.removeChoice(id, c.sku());
    }
    works.save(w);
    for (int i = 0; i < w.choices().size(); i++) {
      Work.Choice c = w.choices().get(i);
      if (c.sku().isEmpty()) addChoice(id, i, c);
      else works.saveChoice(id, i, c);
    }
    catalog.changed();
    return own(artistId, id);
  }

  @Transactional
  Work state(String artistId, String id, String state, Integer version) {
    if (state == null || !Work.STATES.contains(state)) throw Problem.bad("Choose draft, live or hidden.");
    checkVersion(artistId, id, version);
    if (state.equals("live")) checkReady(own(artistId, id));
    works.state(id, state);
    catalog.changed();
    return own(artistId, id);
  }

  /** Relative, and checked in the same step as it is saved, so it can neither undo a sale nor go below zero. */
  @Transactional
  Work stock(String artistId, String sku, Integer change) {
    if (!Ids.isSku(sku)) throw Problem.missing("This choice");
    if (change == null || change == 0 || Math.abs((long) change) > MAX_STOCK) {
      throw Problem.bad("Give a change between 1 and " + MAX_STOCK + ", up or down.");
    }
    String id = db.sql("""
        UPDATE choices c SET stock = c.stock + :change FROM works w
        WHERE w.id = c.work_id AND w.artist_id = :artist AND c.sku = :sku AND c.stock + :change BETWEEN 0 AND LEAST(:max, COALESCE(c.edition, :max))
        RETURNING c.work_id""")
        .param("change", change).param("artist", artistId).param("sku", sku).param("max", MAX_STOCK).query(String.class).optional()
        .orElseThrow(() -> stockProblem(artistId, sku, change));
    catalog.changed();
    return own(artistId, id);
  }

  private Problem stockProblem(String artistId, String sku, int change) {
    Work.Choice c = db.sql("SELECT c.sku, c.label, c.width, c.height, c.price, c.stock, c.edition FROM choices c JOIN works w ON w.id = c.work_id WHERE c.sku = :sku AND w.artist_id = :artist")
        .param("sku", sku).param("artist", artistId).query(Work.Choice.class).optional().orElse(null);
    if (c == null) return Problem.missing("This choice");
    if (change < 0) return Problem.conflict("too_few", "There " + (c.stock() == 1 ? "is" : "are") + " only " + c.stock() + " left. Load the work again to see the latest.");
    if (c.edition() != null) return Problem.conflict("too_many", "That is more than the edition of " + c.edition() + ".");
    return Problem.conflict("too_many", "Stock can go up to " + MAX_STOCK + ".");
  }

  private void checkVersion(String artistId, String id, Integer version) {
    if (!Text.isSlug(id)) throw Problem.missing("This work");
    int now = works.lock(artistId, id).orElseThrow(() -> Problem.missing("This work"));
    if (version == null || version != now) throw changed();
  }

  static Problem changed() { return Problem.conflict("changed", "This was changed somewhere else. Load it again, then make your change."); }

  private void addChoice(String workId, int position, Work.Choice c) {
    // 34 for the work, 16 for the choice and a number after each: never more than 60.
    Ids.claim(workId + "-" + Ids.slug(c.label(), 16, "choice"), sku -> works.addChoice(workId, position,
        new Work.Choice(sku, c.label(), c.width(), c.height(), c.price(), c.stock(), c.edition())));
  }

  /** What a buyer needs to see before a work can be on the wall. */
  private static void checkReady(Work w) {
    Check check = new Check();
    check.need(!w.image().isEmpty(), "image", "Add a picture of the work.");
    check.need(!w.alt().isEmpty(), "alt", "Describe the picture for people who can't see it.");
    check.need(!w.words().isEmpty(), "words", "Say a few words about the work.");
    check.need(!w.choices().isEmpty(), "choices", "Add at least one way to buy it, with a price.");
    check.done();
  }

  /** @param had the choices it has now, by sku */
  private Work checked(String artistId, String id, Given g, Map<String, Work.Choice> had) {
    Check check = new Check();
    String title = check.line("title", g.title(), 120);
    check.need(!title.isEmpty(), "title", "Give the work a title.");
    String kind = check.oneOf("kind", g.kind(), Work.KINDS, "Choose what kind of work it is.");
    String medium = check.line("medium", g.medium(), 120);
    int thisYear = Year.now(clock).getValue();
    int year = check.number("year", g.year() == null ? thisYear : g.year(), 1900, thisYear + 1, "Give the year it was made, from 1900 on.");
    String words = check.block("words", g.words(), 2000);
    String alt = check.line("alt", g.alt(), 300);
    List<String> feelings = check.someOf("feelings", g.feelings(), Work.FEELINGS, "Choose feelings from the list.");
    List<String> colors = check.someOf("colors", g.colors(), Work.COLORS, "Choose colors from the list.");
    List<String> subjects = subjects(check, g.subjects());
    List<Work.Choice> choices = choices(check, g.choices(), had);

    // Without its own size, a work is as big as the first way to buy it.
    boolean sized = g.width() != null && g.width() != 0 || g.height() != null && g.height() != 0;
    Work.Choice first = choices.isEmpty() ? null : choices.getFirst();
    int width = sized ? size(check, "width", g.width()) : first == null ? 0 : first.width();
    int height = sized ? size(check, "height", g.height()) : first == null ? 0 : first.height();

    String image = check.line("image", g.image(), 120);
    // Last, because it marks an uploaded picture as used.
    check.need(image.isEmpty() || pictures.use(artistId, image), "image", "Upload this picture again. It isn't one of yours.");
    check.done();
    return new Work(id, artistId, "", title, kind, medium, year, words, image, alt, width, height, feelings, colors, subjects, "draft", null, 1, choices);
  }

  private static List<String> subjects(Check check, List<String> given) {
    if (given == null) return List.of();
    List<String> clean = given.stream().map(s -> check.line("subjects", s, 40).toLowerCase(Locale.ROOT)).filter(s -> !s.isEmpty()).distinct().toList();
    check.need(clean.size() <= MAX_SUBJECTS, "subjects", "Keep this to " + MAX_SUBJECTS + " subjects.");
    return clean;
  }

  private static List<Work.Choice> choices(Check check, List<GivenChoice> given, Map<String, Work.Choice> had) {
    if (given == null) return List.of();
    if (given.size() > MAX_CHOICES) {
      check.add("choices", "Keep this to " + MAX_CHOICES + " ways to buy it.");
      return List.of();
    }
    List<Work.Choice> choices = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (int i = 0; i < given.size(); i++) {
      GivenChoice c = given.get(i);
      String at = "choices." + i + ".";
      if (c == null) {
        check.add("choices", "Fill in each way to buy it.");
        continue;
      }
      String label = check.line(at + "label", c.label(), 60);
      check.need(!label.isEmpty(), at + "label", "Give this choice a name, such as Original.");
      check.need(c.price() != null && c.price() > 0 && c.price() <= Money.MAX, at + "price", "Give a price above zero, up to 1,000,000.");
      int width = size(check, at + "width", c.width());
      int height = size(check, at + "height", c.height());
      if (c.edition() != null) check.number(at + "edition", c.edition(), 1, MAX_STOCK, "Give an edition from 1 to " + MAX_STOCK + ", or leave it empty.");

      // A new work has no skus yet, so any it came with are left out and new ones made.
      String sku = c.sku() == null || had.isEmpty() ? "" : c.sku();
      Work.Choice before = had.get(sku);
      check.need(sku.isEmpty() || before != null && seen.add(sku), at + "sku", "This choice is no longer there. Load the work again.");
      // For a choice that is already there, the stock sent along may be older than the last sale. Only /stock changes it.
      int stock = before != null ? before.stock() : check.number(at + "stock", c.stock(), 0, MAX_STOCK, "Give how many there are, from 0 to " + MAX_STOCK + ".");
      check.need(c.edition() == null || stock <= c.edition(), at + "edition", "The edition can't be smaller than the " + stock + " in stock.");
      choices.add(new Work.Choice(sku, label, width, height, c.price() == null ? 0 : c.price(), stock, c.edition()));
    }
    return choices;
  }

  private static int size(Check check, String field, Integer value) {
    return check.number(field, value, 1, MAX_LENGTH, "Give a size above zero, up to 10 meters.");
  }

  private static Work with(Work w, String id) {
    return new Work(id, w.artistId(), w.artistName(), w.title(), w.kind(), w.medium(), w.year(), w.words(), w.image(), w.alt(), w.width(), w.height(),
        w.feelings(), w.colors(), w.subjects(), w.state(), w.publishedAt(), w.version(), w.choices());
  }
}
