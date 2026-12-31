package com.vinaykumarpatnaik.shops.gallery;

import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import com.vinaykumarpatnaik.shops.common.People;
import com.vinaykumarpatnaik.shops.common.Person;

@Repository
class PersonStore implements People {
  private final JdbcClient db;

  PersonStore(JdbcClient db) { this.db = db; }

  @Override
  public Optional<Person> find(String email) {
    // A sign-in can carry any text, and PostgreSQL refuses a zero character.
    if (email.indexOf('\0') >= 0) return Optional.empty();
    return db.sql("SELECT email, name, role, artist_id FROM people WHERE email = :email").param("email", email).query(Person.class).optional();
  }

  List<Person> all() {
    return db.sql("SELECT email, name, role, artist_id FROM people ORDER BY role DESC, name, email").query(Person.class).list();
  }

  List<String> emails(String artistId) {
    return db.sql("SELECT email FROM people WHERE artist_id = :artist ORDER BY email").param("artist", artistId).query(String.class).list();
  }

  /** Does nothing when the address is already there, so check who it belongs to afterwards. */
  void add(Person p) {
    db.sql("INSERT INTO people (email, name, role, artist_id) VALUES (:email, :name, :role, :artist) ON CONFLICT DO NOTHING")
        .param("email", p.email()).param("name", p.name()).param("role", p.role().name()).param("artist", p.artistId()).update();
  }

  void removeFromArtist(String artistId, List<String> emails) {
    if (!emails.isEmpty()) {
      db.sql("DELETE FROM people WHERE artist_id = :artist AND email IN (:emails)").param("artist", artistId).param("emails", emails).update();
    }
  }
}
