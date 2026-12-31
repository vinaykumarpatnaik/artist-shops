package com.vinaykumarpatnaik.shops.gallery;

import java.time.Clock;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class ArtistStore {
  private static final String FIELDS = "SELECT id, name, place, line, story, active, version FROM artists ";
  private final JdbcClient db;
  private final Clock clock;

  ArtistStore(JdbcClient db, Clock clock) {
    this.db = db;
    this.clock = clock;
  }

  List<Artist> all() { return db.sql(FIELDS + "ORDER BY name, id").query(Artist.class).list(); }

  List<Artist> active() { return db.sql(FIELDS + "WHERE active ORDER BY name, id").query(Artist.class).list(); }

  Optional<Artist> find(String id) { return db.sql(FIELDS + "WHERE id = :id").param("id", id).query(Artist.class).optional(); }

  /** Also holds the row until the transaction ends, so two changes to one artist take turns. */
  Optional<Artist> lock(String id) { return db.sql(FIELDS + "WHERE id = :id FOR UPDATE").param("id", id).query(Artist.class).optional(); }

  /** False when the id is taken. */
  boolean add(Artist a) {
    return db.sql("""
        INSERT INTO artists (id, name, place, line, story, active, version, created_at)
        VALUES (:id, :name, :place, :line, :story, :active, :version, :now) ON CONFLICT DO NOTHING""")
        .param("id", a.id()).param("name", a.name()).param("place", a.place()).param("line", a.line()).param("story", a.story())
        .param("active", a.active()).param("version", a.version()).param("now", clock.millis()).update() == 1;
  }

  void save(Artist a) {
    db.sql("UPDATE artists SET name = :name, place = :place, line = :line, story = :story, active = :active, version = :version WHERE id = :id")
        .param("id", a.id()).param("name", a.name()).param("place", a.place()).param("line", a.line()).param("story", a.story())
        .param("active", a.active()).param("version", a.version()).update();
  }
}
