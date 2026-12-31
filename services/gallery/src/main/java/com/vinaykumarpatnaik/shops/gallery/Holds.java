package com.vinaykumarpatnaik.shops.gallery;

import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import com.vinaykumarpatnaik.shops.common.Problem;

/**
 * Stock taken for an order while it is being paid. Taking is all or nothing.
 *
 * <p>Every operation locks the hold first and then the choices in sku order, so no two can wait for each other,
 * and whoever gets a hold's row first, the payment or the clock, decides what becomes of it.
 */
@Service
class Holds {
  static final Duration LASTS = Duration.ofMinutes(45);
  private static final Duration FORGET_AFTER = Duration.ofDays(30);
  private static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]{4,64}");
  private static final Logger log = LoggerFactory.getLogger(Holds.class);

  record Wanted(String sku, Integer qty) {}

  /** A choice as it was at that moment. {@code stock} is what is left, after taking. */
  record Line(String sku, int qty, String workId, String title, String label, String image, String artistId, String artistName, long price, int stock) {}

  record Priced(String sku, String workId, String title, String label, String image, String artistId, String artistName, long price, int stock) {
    Line line(int qty, int left) { return new Line(sku, qty, workId, title, label, image, artistId, artistName, price, left); }
  }

  /** @param code gone, sold_out or fewer; {@code most} is how many can still be had */
  record QuoteProblem(String sku, String code, String message, int most) {}

  record Answer(List<Line> lines, List<QuoteProblem> problems) {}

  private record Row(String state, String asked, String answer, Long keptAt) {}

  private static final String FOR_SALE = """
      SELECT c.sku, w.id AS work_id, w.title, c.label, w.image, a.id AS artist_id, a.name AS artist_name, c.price, c.stock
      FROM choices c JOIN works w ON w.id = c.work_id JOIN artists a ON a.id = w.artist_id
      WHERE c.sku IN (:skus) AND w.state = 'live' AND a.active ORDER BY c.sku""";

  private final JdbcClient db;
  private final GallerySettings settings;
  private final Catalog catalog;
  private final JsonMapper json;
  private final TransactionTemplate transaction;
  private final Clock clock;

  Holds(JdbcClient db, GallerySettings settings, Catalog catalog, JsonMapper json, TransactionTemplate transaction, Clock clock) {
    this.db = db;
    this.settings = settings;
    this.catalog = catalog;
    this.json = json;
    this.transaction = transaction;
    this.clock = clock;
  }

  List<Priced> prices(List<String> skus) {
    if (skus == null || skus.size() > 100) throw Problem.bad("Ask for up to 100 skus.");
    List<String> known = skus.stream().filter(Ids::isSku).distinct().toList();
    if (known.isEmpty()) return List.of();
    Map<String, Priced> found = priced(db.sql(FOR_SALE).param("skus", known));
    return known.stream().filter(found::containsKey).map(found::get).toList();
  }

  @Transactional
  Answer take(String id, List<Wanted> lines) {
    checkId(id);
    TreeMap<String, Integer> wanted = wanted(lines);
    String asked = wanted.entrySet().stream().map(e -> e.getKey() + " " + e.getValue()).collect(Collectors.joining("\n"));
    long now = clock.millis();
    // A second request with the same id waits here until the first is saved, then reads its answer.
    int added = db.sql("INSERT INTO holds (id, state, asked, made_at, expires_at) VALUES (:id, 'held', :asked, :now, :until) ON CONFLICT DO NOTHING")
        .param("id", id).param("asked", asked).param("now", now).param("until", now + LASTS.toMillis()).update();
    if (added == 0) return again(id, asked);

    List<String> skus = wanted.keySet().stream().filter(Ids::isSku).toList();
    Map<String, Priced> found = skus.isEmpty() ? Map.of() : priced(db.sql(FOR_SALE + "\nFOR UPDATE OF c").param("skus", skus));
    List<QuoteProblem> problems = new ArrayList<>();
    wanted.forEach((sku, qty) -> problem(sku, qty, found.get(sku)).ifPresent(problems::add));
    boolean take = problems.isEmpty();
    List<Line> answered = new ArrayList<>();
    for (var e : wanted.entrySet()) {
      Priced p = found.get(e.getKey());
      if (p != null) answered.add(p.line(e.getValue(), take ? p.stock() - e.getValue() : p.stock()));
    }
    Answer answer = new Answer(answered, problems);
    if (take) {
      for (Line l : answered) {
        int taken = db.sql("UPDATE choices SET stock = stock - :qty WHERE sku = :sku AND stock >= :qty").param("qty", l.qty()).param("sku", l.sku()).update();
        if (taken != 1) throw new IllegalStateException("Stock changed while it was locked");
        db.sql("INSERT INTO hold_lines (hold_id, sku, qty) VALUES (:id, :sku, :qty)").param("id", id).param("sku", l.sku()).param("qty", l.qty()).update();
      }
      catalog.changed();
    }
    db.sql("UPDATE holds SET answer = :answer, state = :state WHERE id = :id")
        .param("answer", json.writeValueAsString(answer)).param("state", take ? "held" : "released").param("id", id).update();
    return answer;
  }

  /** The sale is final. Late is fine as long as the stock is still held. */
  @Transactional
  void keep(String id) {
    checkId(id);
    Row hold = lock(id).orElseThrow(Holds::expired);
    // Kept once is kept, even when everything came back later as a return.
    if (hold.keptAt() != null) return;
    if (!hold.state().equals("held")) throw expired();
    db.sql("UPDATE holds SET state = 'kept', kept_at = :now WHERE id = :id").param("now", clock.millis()).param("id", id).update();
  }

  /** @param skus the lines to give back; null for all that are left. Each goes back at most once, however often this is called. */
  @Transactional
  void release(String id, List<String> skus) {
    checkId(id);
    Optional<Row> hold = lock(id);
    if (hold.isEmpty()) {
      // It may still be on its way. Remember that nobody wants it, so it takes nothing when it arrives.
      long now = clock.millis();
      int added = db.sql("INSERT INTO holds (id, state, made_at, expires_at) VALUES (:id, 'released', :now, :now) ON CONFLICT DO NOTHING").param("id", id).param("now", now).update();
      if (added == 1) return;
      hold = lock(id);
    }
    if (!hold.orElseThrow().state().equals("released")) giveBack(id, skus);
  }

  @Scheduled(fixedDelayString = "${shops.holds.check-every}", initialDelayString = "${shops.holds.check-every}")
  void expire() {
    int expired = 0;
    // One transaction each, and holds another instance is working on are skipped.
    while (Boolean.TRUE.equals(transaction.execute(t -> expireOne()))) expired++;
    if (expired > 0) log.info("Gave back the stock of {} unpaid holds", expired);
    db.sql("DELETE FROM holds WHERE state = 'released' AND kept_at IS NULL AND made_at < :before").param("before", clock.millis() - FORGET_AFTER.toMillis()).update();
  }

  private boolean expireOne() {
    Optional<String> id = db.sql("SELECT id FROM holds WHERE state = 'held' AND expires_at <= :now ORDER BY expires_at LIMIT 1 FOR UPDATE SKIP LOCKED")
        .param("now", clock.millis()).query(String.class).optional();
    id.ifPresent(i -> giveBack(i, null));
    return id.isPresent();
  }

  /** The hold's row must be locked. */
  private void giveBack(String id, List<String> skus) {
    List<Wanted> left = db.sql("SELECT sku, qty FROM hold_lines WHERE hold_id = :id AND NOT given_back ORDER BY sku").param("id", id).query(Wanted.class).list();
    int back = 0;
    for (Wanted line : left) {
      if (skus != null && !skus.contains(line.sku())) continue;
      db.sql("UPDATE choices SET stock = stock + :qty WHERE sku = :sku").param("qty", line.qty()).param("sku", line.sku()).update();
      db.sql("UPDATE hold_lines SET given_back = TRUE WHERE hold_id = :id AND sku = :sku").param("id", id).param("sku", line.sku()).update();
      back++;
    }
    if (back == left.size()) db.sql("UPDATE holds SET state = 'released' WHERE id = :id").param("id", id).update();
    if (back > 0) catalog.changed();
  }

  private Answer again(String id, String asked) {
    Row first = lock(id).orElseThrow(Holds::expired);
    if (first.asked() == null) throw expired();
    if (!first.asked().equals(asked)) throw Problem.conflict("key_used", "This hold was already used for something else.");
    return json.readValue(first.answer(), Answer.class);
  }

  private Optional<Row> lock(String id) {
    return db.sql("SELECT state, asked, answer, kept_at FROM holds WHERE id = :id FOR UPDATE").param("id", id).query(Row.class).optional();
  }

  private static Map<String, Priced> priced(JdbcClient.StatementSpec sql) {
    Map<String, Priced> found = new HashMap<>();
    sql.query(Priced.class).list().forEach(p -> found.put(p.sku(), p));
    return found;
  }

  /** The same sku on two lines counts as one. Sorted, so equal requests look equal. */
  private TreeMap<String, Integer> wanted(List<Wanted> lines) {
    if (lines == null || lines.isEmpty() || lines.size() > settings.maxLines()) throw Problem.bad("Send between 1 and " + settings.maxLines() + " lines.");
    TreeMap<String, Integer> wanted = new TreeMap<>();
    for (Wanted w : lines) {
      if (w == null || w.sku() == null || w.sku().length() > 80 || w.sku().indexOf('\0') >= 0 || w.qty() == null || w.qty() < 1 || w.qty() > settings.maxEach()) {
        throw Problem.bad("Each line needs a sku and a quantity from 1 to " + settings.maxEach() + ".");
      }
      wanted.merge(w.sku(), w.qty(), Integer::sum);
    }
    if (wanted.values().stream().anyMatch(q -> q > settings.maxEach())) throw Problem.bad("Ask for " + settings.maxEach() + " of one thing at most.");
    return wanted;
  }

  private static Optional<QuoteProblem> problem(String sku, int qty, Priced p) {
    if (p == null) return Optional.of(new QuoteProblem(sku, "gone", "This work is no longer for sale. Remove it to go on.", 0));
    String what = "\u201c" + p.title() + "\u201d, " + p.label() + ",";
    if (p.stock() == 0) return Optional.of(new QuoteProblem(sku, "sold_out", what + " has sold. Remove it to go on.", 0));
    if (p.stock() < qty) return Optional.of(new QuoteProblem(sku, "fewer", "Only " + p.stock() + " left of " + what + " so choose fewer.", p.stock()));
    return Optional.empty();
  }

  private static void checkId(String id) {
    if (id == null || !ID.matcher(id).matches()) throw Problem.bad("The hold needs an id of 4 to 64 letters, digits and dashes.");
  }

  private static Problem expired() { return Problem.conflict("expired", "This hold has ended and its stock went back."); }
}
