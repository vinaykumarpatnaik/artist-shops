package com.vinaykumarpatnaik.shops.gallery;

import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Reading and writing works. The rules about who may do what are in {@link StudioWorks}. */
@Repository
class WorkStore {
  private static final String LIVE = "w.state = 'live' AND a.active";
  private final JdbcClient db;
  private final Clock clock;

  WorkStore(JdbcClient db, Clock clock) {
    this.db = db;
    this.clock = clock;
  }

  /** One consistent picture, so a work never appears with choices from another moment. */
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  List<Work> live() { return read(LIVE + " ORDER BY w.published_at DESC, w.id", Map.of()); }

  List<Work> live(String artistId) {
    return read(LIVE + " AND w.artist_id = :artist ORDER BY w.published_at DESC, w.id", Map.of("artist", artistId));
  }

  Optional<Work> findLive(String id) { return read(LIVE + " AND w.id = :id", Map.of("id", id)).stream().findFirst(); }

  List<Work> own(String artistId) {
    return read("w.artist_id = :artist ORDER BY w.created_at DESC, w.id", Map.of("artist", artistId));
  }

  Optional<Work> own(String artistId, String id) {
    return read("w.artist_id = :artist AND w.id = :id", Map.of("artist", artistId, "id", id)).stream().findFirst();
  }

  /** Holds the work's row until the transaction ends. Empty when it isn't this artist's. */
  Optional<Integer> lock(String artistId, String id) {
    return db.sql("SELECT version FROM works WHERE id = :id AND artist_id = :artist FOR UPDATE")
        .param("id", id).param("artist", artistId).query(Integer.class).optional();
  }

  /** False when the id is taken. */
  boolean add(Work w) {
    return fields(db.sql("""
        INSERT INTO works (id, artist_id, title, kind, medium, year, words, image, alt, width, height, feelings, colors, subjects, state, published_at, version, created_at)
        VALUES (:id, :artist, :title, :kind, :medium, :year, :words, :image, :alt, :width, :height, :feelings, :colors, :subjects, :state, :published, :version, :now)
        ON CONFLICT DO NOTHING"""), w).param("state", w.state()).param("published", w.publishedAt()).param("version", w.version()).param("now", clock.millis()).update() == 1;
  }

  void save(Work w) {
    fields(db.sql("""
        UPDATE works SET title = :title, kind = :kind, medium = :medium, year = :year, words = :words, image = :image, alt = :alt, width = :width, height = :height,
          feelings = :feelings, colors = :colors, subjects = :subjects, version = version + 1
        WHERE id = :id AND artist_id = :artist"""), w).update();
  }

  void state(String id, String state) {
    // The first day it went live stays, so hiding and showing a work doesn't make it new again.
    db.sql("UPDATE works SET state = :state, version = version + 1, published_at = CASE WHEN :state = 'live' THEN COALESCE(published_at, :now) ELSE published_at END WHERE id = :id")
        .param("id", id).param("state", state).param("now", clock.millis()).update();
  }

  /** Holds the choices until the transaction ends. Always in sku order, as {@link Holds} does, so the two can't block each other. */
  Map<String, Work.Choice> lockChoices(String workId) {
    Map<String, Work.Choice> found = new HashMap<>();
    db.sql("SELECT sku, label, width, height, price, stock, edition FROM choices WHERE work_id = :work ORDER BY sku FOR UPDATE")
        .param("work", workId).query(Work.Choice.class).list().forEach(c -> found.put(c.sku(), c));
    return found;
  }

  boolean addChoice(String workId, int position, Work.Choice c) {
    return db.sql("""
        INSERT INTO choices (sku, work_id, position, label, width, height, price, stock, edition)
        VALUES (:sku, :work, :position, :label, :width, :height, :price, :stock, :edition) ON CONFLICT DO NOTHING""")
        .param("sku", c.sku()).param("work", workId).param("position", position).param("label", c.label()).param("width", c.width()).param("height", c.height())
        .param("price", c.price()).param("stock", c.stock()).param("edition", c.edition()).update() == 1;
  }

  /** Everything but the stock, which only ever changes by an amount. */
  void saveChoice(String workId, int position, Work.Choice c) {
    db.sql("UPDATE choices SET position = :position, label = :label, width = :width, height = :height, price = :price, edition = :edition WHERE sku = :sku AND work_id = :work")
        .param("sku", c.sku()).param("work", workId).param("position", position).param("label", c.label()).param("width", c.width()).param("height", c.height())
        .param("price", c.price()).param("edition", c.edition()).update();
  }

  /** In an order now, or ever sold. An order that was never paid doesn't count. */
  boolean ordered(String sku) {
    return db.sql("SELECT EXISTS (SELECT 1 FROM hold_lines l JOIN holds h ON h.id = l.hold_id WHERE l.sku = :sku AND (h.state = 'held' OR h.kept_at IS NOT NULL))")
        .param("sku", sku).query(Boolean.class).single();
  }

  void removeChoice(String workId, String sku) {
    db.sql("DELETE FROM choices WHERE sku = :sku AND work_id = :work").param("sku", sku).param("work", workId).update();
  }

  private static JdbcClient.StatementSpec fields(JdbcClient.StatementSpec sql, Work w) {
    return sql.param("id", w.id()).param("artist", w.artistId()).param("title", w.title()).param("kind", w.kind()).param("medium", w.medium()).param("year", w.year())
        .param("words", w.words()).param("image", w.image()).param("alt", w.alt()).param("width", w.width()).param("height", w.height())
        .param("feelings", w.feelings().toArray(String[]::new)).param("colors", w.colors().toArray(String[]::new)).param("subjects", w.subjects().toArray(String[]::new));
  }

  /** @param where only ever text from this class; values go in {@code params} */
  private List<Work> read(String where, Map<String, ?> params) {
    Map<String, List<Work.Choice>> choices = new HashMap<>();
    List<Work> works = db.sql("SELECT w.*, a.name AS artist_name FROM works w JOIN artists a ON a.id = w.artist_id WHERE " + where)
        .params(params).query((row, n) -> work(row, choices)).list();
    if (works.isEmpty()) return works;
    db.sql("SELECT * FROM choices WHERE work_id = ANY(:ids) ORDER BY work_id, position").param("ids", choices.keySet().toArray(String[]::new))
        .query(row -> { choices.get(row.getString("work_id")).add(choice(row)); });
    return works;
  }

  private static Work work(ResultSet row, Map<String, List<Work.Choice>> choices) throws SQLException {
    String id = row.getString("id");
    return new Work(id, row.getString("artist_id"), row.getString("artist_name"), row.getString("title"), row.getString("kind"), row.getString("medium"), row.getInt("year"),
        row.getString("words"), row.getString("image"), row.getString("alt"), row.getInt("width"), row.getInt("height"),
        texts(row.getArray("feelings")), texts(row.getArray("colors")), texts(row.getArray("subjects")),
        row.getString("state"), row.getObject("published_at", Long.class), row.getInt("version"), choices.computeIfAbsent(id, k -> new ArrayList<>()));
  }

  private static Work.Choice choice(ResultSet row) throws SQLException {
    return new Work.Choice(row.getString("sku"), row.getString("label"), row.getInt("width"), row.getInt("height"), row.getLong("price"), row.getInt("stock"),
        row.getObject("edition", Integer.class));
  }

  private static List<String> texts(Array array) throws SQLException { return List.of((String[]) array.getArray()); }
}
