package com.vinaykumarpatnaik.shops.orders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import tools.jackson.databind.JsonNode;

class PrivacyTest extends Running {
  @Test
  void aWrongKeyAndAMissingOrderLookTheSame() {
    Placed p = place("ask", "ferry", 1), other = place("ask", "tide", 1);
    Reply missing = get("/api/orders/ZZZZZ-ZZZZZ", other.key());
    assertThat(missing.status()).isEqualTo(404);
    List<Reply> all = new ArrayList<>(List.of(get("/api/orders/" + p.id()), get("/api/orders/" + p.id(), other.key()), get("/api/orders/" + p.id(), "X-Order-Key", "x"),
        get("/api/orders/nonsense", p.key())));
    for (String path : List.of("cancel", "forget")) all.add(post("/api/orders/" + p.id() + "/" + path, Map.of(), other.key()));
    all.add(post("/api/orders/" + p.id() + "/confirm", Map.of("accept", true), other.key()));
    assertThat(all).allMatch(r -> r.equals(missing));
    assertThat(order(p).at("/state").asString()).isEqualTo("waiting");
  }

  @Test
  void anOrderIsFoundByNumberAndEmailTogether() {
    Placed p = place("approve", "ferry", 1);
    String typed = p.id().toLowerCase().replace("-", "").replace('0', 'o').replace('1', 'l');
    Reply found = post("/api/orders/find", Map.of("number", " " + typed + " ", "email", EMAIL.toUpperCase()));
    assertThat(found.at("/id").asString()).isEqualTo(p.id());
    assertThat(found.at("/access").asString()).isEqualTo(p.access());
    Reply wrongEmail = post("/api/orders/find", Map.of("number", p.id(), "email", "x@example.com"));
    assertThat(wrongEmail.status()).isEqualTo(404);
    assertThat(post("/api/orders/find", Map.of("number", "ZZZZZ-ZZZZZ", "email", EMAIL))).isEqualTo(wrongEmail);
    assertThat(post("/api/orders/find", Map.of())).isEqualTo(wrongEmail);
  }

  @Test
  void anArtistNeverReachesAnotherArtistsParcel() {
    Placed p = place("approve", "ferry", 1, "owl", 1);
    String mine = p.id() + "-1", theirs = p.id() + "-2";
    Reply missing = get("/api/studio/parcels/ZZZZZ-ZZZZZ-1", as(MIRA));
    assertThat(missing.status()).isEqualTo(404);
    assertThat(get("/api/studio/parcels/" + theirs, as(MIRA))).isEqualTo(missing);
    assertThat(get("/api/studio/parcels/nonsense", as(MIRA))).isEqualTo(missing);
    // Also with the right version, and also when the version is wrong: neither says whether the parcel is there.
    for (int version : List.of(2, 9)) {
      assertThat(step(MIRA, theirs, "pack", version)).isEqualTo(missing);
      assertThat(post("/api/studio/parcels/" + theirs + "/refund", Map.of("amount", 1, "version", version), as(MIRA))).isEqualTo(missing);
    }
    JsonNode list = get("/api/studio/parcels", as(MIRA)).body();
    assertThat(list.at("/items").valueStream().map(x -> x.at("/id").asString())).containsExactly(mine);
    for (JsonNode shown : List.of(list, get("/api/studio/parcels/" + mine, as(MIRA)).body(), get("/api/studio/sales", as(MIRA)).body(), step(MIRA, mine, "pack", 2).body())) {
      assertThat(shown.toString()).doesNotContainIgnoringCase(EMAIL).doesNotContain("\"email\"", "omas", "owl");
    }
    assertThat(list.at("/items/0/customer/name").asString()).isEqualTo(NAME);
    assertThat(list.at("/items/0/customer/address/street").asString()).isEqualTo(STREET);
    assertThat(get("/api/studio/parcels/" + theirs, as(TOMAS)).at("/parcel/version").asInt()).isEqualTo(2);
  }

  @Test
  void everyDoorChecksWhoIsThere() {
    Placed p = place("approve", "ferry", 1);
    gallery.person("nobody@example.com", "Nobody", "ARTIST", null);
    String parcel = p.id() + "-1";
    for (String path : List.of("/api/studio/parcels", "/api/studio/parcels/" + parcel, "/api/studio/sales")) {
      assertThat(get(path).status()).isEqualTo(401);
      for (String who : List.of(OWNER, "stranger@example.com", "nobody@example.com")) assertThat(get(path, as(who)).status()).isEqualTo(403);
    }
    for (String path : List.of("/api/office/orders", "/api/office/orders/" + p.id(), "/api/office/sales")) {
      assertThat(get(path).status()).isEqualTo(401);
      assertThat(get(path, as(MIRA)).status()).isEqualTo(403);
      assertThat(get(path, as(OWNER)).status()).isEqualTo(200);
    }
    assertThat(post("/api/office/parcels/" + parcel + "/refund", Map.of("amount", 1, "version", 2), as(MIRA)).status()).isEqualTo(403);
    assertThat(step(OWNER, parcel, "pack", 2).status()).isEqualTo(403);
    for (String token : List.of(gallery.token(MIRA, "https://elsewhere.example", StubGallery.AUDIENCE, 3600), gallery.token(MIRA, StubGallery.ISSUER, "other", 3600),
        gallery.token(MIRA, StubGallery.ISSUER, StubGallery.AUDIENCE, -3600), "x.y.z")) {
      assertThat(get("/api/studio/parcels", "Authorization", "Bearer " + token).status()).isEqualTo(401);
    }
  }

  @Test
  void pagesFollowOneAnotherWithoutGaps() {
    for (int i = 0; i < 5; i++) gallery.sell("t" + i, "T" + i, "mira", 100, 50);
    for (int i = 0; i < 31; i++) { place("approve", "t" + i % 5, 1); if (i % 3 == 0) clock.add(Duration.ofSeconds(1)); }
    List<String> parcels = new ArrayList<>(), orders = new ArrayList<>();
    for (String next = ""; next != null; ) {
      JsonNode page = get("/api/studio/parcels?before=" + next, as(MIRA)).body();
      page.at("/items").forEach(p -> parcels.add(p.at("/id").asString()));
      next = page.at("/next").asString(null);
    }
    for (String next = ""; next != null; ) {
      JsonNode page = get("/api/office/orders?before=" + next, as(OWNER)).body();
      page.at("/items").forEach(o -> orders.add(o.at("/id").asString() + "-1"));
      next = page.at("/next").asString(null);
    }
    assertThat(parcels).hasSize(31).doesNotHaveDuplicates().isEqualTo(orders);
    assertThat(get("/api/studio/parcels?before=nonsense", as(MIRA)).status()).isEqualTo(422);
    assertThat(get("/api/studio/parcels?state=packed", as(MIRA)).at("/items").size()).isZero();
    assertThat(get("/api/studio/parcels?state=new", as(MIRA)).at("/items").size()).isEqualTo(25);
  }

  @Test
  void theOwnerFindsOrdersInTheirOwnWords() {
    Placed p = place("approve", "ferry", 1), q = place("approve", "owl", 1);
    assertThat(found(p.id().toLowerCase())).containsExactly(p.id());
    assertThat(found("quillf")).containsExactlyInAnyOrder(p.id(), q.id());
    assertThat(found("zelda.quill")).hasSize(2);
    assertThat(found("tomas")).containsExactly(q.id());
    for (String none : List.of("100%25", "_", "%5C", "'")) assertThat(found(none)).isEmpty();
    assertThat(get("/api/office/orders/" + p.id(), as(OWNER)).at("/order/customer/email").asString()).isEqualTo(EMAIL);
  }

  private List<String> found(String q) {
    return get("/api/office/orders?q=" + q, as(OWNER)).at("/items").valueStream().map(o -> o.at("/id").asString()).toList();
  }

  @Test
  void forgettingReallyErases() {
    Map<String, Object> request = checkout("approve", "ferry", 1);
    Reply r = post("/api/orders", request);
    Placed p = new Placed(r.at("/order/id").asString(), r.at("/access").asString()), stays = place("approve", "tide", 1);
    String mark = db.sql("select mark from checkouts where order_id = :id").param("id", p.id()).query(String.class).single();
    assertThat(post("/api/orders/" + p.id() + "/forget", Map.of(), p.key()).code()).isEqualTo("wrong_step");
    take(MIRA, p.id() + "-1", "pack");
    post("/api/studio/parcels/" + p.id() + "-1/step", Map.of("step", "send", "version", 3, "tracking", "TRACK-ME"), as(MIRA));
    take(MIRA, p.id() + "-1", "deliver");
    assertThat(everythingStored()).contains(EMAIL, "TRACK-ME", mark);

    JsonNode o = post("/api/orders/" + p.id() + "/forget", Map.of(), p.key()).at("/order");
    assertThat(o.at("/forgotten").asBoolean()).isTrue();
    assertThat(o.at("/customer").toString()).isEqualTo("{\"name\":\"\",\"email\":\"\",\"note\":\"\",\"address\":null}");
    assertThat(o.at("/can").size()).isZero();
    assertThat(post("/api/orders/" + p.id() + "/forget", Map.of(), p.key()).status()).isEqualTo(200);
    post("/api/orders/" + stays.id() + "/cancel", Map.of(), stays.key());
    post("/api/orders/" + stays.id() + "/forget", Map.of(), stays.key());
    settled();
    assertThat(everythingStored()).doesNotContainIgnoringCase(NAME).doesNotContain(EMAIL, STREET, CITY, NOTE, "90001", "TRACK-ME", mark);

    assertThat(post("/api/orders/find", Map.of("number", p.id(), "email", EMAIL)).status()).isEqualTo(404);
    assertThat(post("/api/orders/find", Map.of("number", p.id(), "email", "")).status()).isEqualTo(404);
    assertThat(post("/api/orders", request).code()).isEqualTo("key_used");
    // The artist can still take it back, without learning anything new.
    JsonNode parcel = get("/api/studio/parcels/" + p.id() + "-1", as(MIRA)).at("/parcel");
    assertThat(parcel.at("/forgotten").asBoolean()).isTrue();
    assertThat(step(MIRA, p.id() + "-1", "return", parcel.at("/version").asInt()).status()).isEqualTo(200);
  }

  /** Every row of every table, as text. */
  private String everythingStored() {
    StringBuilder all = new StringBuilder();
    for (String table : db.sql("select tablename from pg_tables where schemaname = 'public'").query(String.class).list()) {
      db.sql("select t::text from " + table + " t").query(String.class).list().forEach(row -> all.append(row).append('\n'));
    }
    return all.toString();
  }

  @Test
  void detailsGoOnTheirOwnNinetyDaysAfterClosing() {
    Placed closed = place("approve", "ferry", 1), open = place("approve", "tide", 1);
    take(MIRA, closed.id() + "-1", "pack", "send");
    clock.add(Duration.ofDays(20));
    take(MIRA, closed.id() + "-1", "deliver");
    clock.add(Duration.ofDays(89));
    jobs.forget();
    assertThat(order(closed).at("/customer/name").asString()).isEqualTo(NAME);
    clock.add(Duration.ofDays(2));
    jobs.forget();
    assertThat(order(closed).at("/forgotten").asBoolean()).isTrue();
    assertThat(order(open).at("/customer/name").asString()).isEqualTo(NAME);
  }

  /** The books are checked for the buyer's details after every test. This one makes the database itself complain about them. */
  @Test
  void aDatabaseErrorDoesNotQuoteTheBuyer() {
    place("approve", "ferry", 1);
    assertThatThrownBy(() -> db.sql("update orders set state = 'nonsense'").update()).isInstanceOf(DataAccessException.class)
        .satisfies(e -> { for (String word : PRIVATE) assertThat((e + " " + e.getCause()).toLowerCase()).doesNotContain(word); });
  }
}
