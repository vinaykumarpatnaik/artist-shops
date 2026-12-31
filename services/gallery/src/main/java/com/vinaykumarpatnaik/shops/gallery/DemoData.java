package com.vinaykumarpatnaik.shops.gallery;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import com.vinaykumarpatnaik.shops.common.Person;

/** Hangs the demo's works on the wall, once, when the gallery has nobody in it yet. */
@Profile("demo")
@Component
class DemoData implements ApplicationRunner {
  private static final Logger log = LoggerFactory.getLogger(DemoData.class);

  private record Demo(List<Artist> artists, List<Me> people, List<Work> works) {}

  private final JdbcClient db;
  private final ArtistStore artists;
  private final PersonStore people;
  private final WorkStore works;
  private final Catalog catalog;
  private final JsonMapper json;
  private final TransactionTemplate transaction;

  DemoData(JdbcClient db, ArtistStore artists, PersonStore people, WorkStore works, Catalog catalog, JsonMapper json, TransactionTemplate transaction) {
    this.db = db;
    this.artists = artists;
    this.people = people;
    this.works = works;
    this.catalog = catalog;
    this.json = json;
    this.transaction = transaction;
  }

  @Override
  public void run(ApplicationArguments args) throws IOException { load(new ClassPathResource("demo.json")); }

  void load(Resource file) throws IOException {
    if (!file.exists()) {
      log.warn("There is no demo.json, so the gallery starts empty");
      return;
    }
    Demo demo;
    try (InputStream in = file.getInputStream()) {
      demo = json.readValue(in, Demo.class);
    }
    transaction.executeWithoutResult(t -> {
      // Two demos starting together take turns, and the second finds the first one's artists.
      db.sql("LOCK TABLE artists IN EXCLUSIVE MODE").update();
      if (!artists.all().isEmpty()) return;
      demo.artists.forEach(artists::add);
      demo.people.forEach(p -> people.add(new Person(p.email().toLowerCase(Locale.ROOT), p.name(), Person.Role.valueOf(p.role().toUpperCase(Locale.ROOT)), p.artistId())));
      for (Work w : demo.works) {
        works.add(w);
        for (int i = 0; i < w.choices().size(); i++) works.addChoice(w.id(), i, w.choices().get(i));
      }
      catalog.changed();
      log.info("Loaded the demo: {} artists and {} works", demo.artists.size(), demo.works.size());
    });
  }
}
