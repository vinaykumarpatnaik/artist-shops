package com.vinaykumarpatnaik.shops.gallery;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

class StudioTest extends GalleryTest {
  private static Map<String, Object> fields(Object... pairs) {
    Map<String, Object> m = new HashMap<>(Map.of("title", "Evening Tide", "kind", "print", "medium", "Linocut", "year", 2025, "words", "Two colors, one tide.", "image", "art/evening-tide.svg",
        "alt", "A dark sea", "width", 200, "height", 300, "feelings", List.of("moody")));
    m.put("colors", List.of("blue"));
    m.put("subjects", List.of("Sea", "sea", " "));
    m.put("choices", List.of(choiceOf("label", "Print", "price", 4000, "stock", 5, "edition", 50)));
    for (int i = 0; i < pairs.length; i += 2) m.put((String) pairs[i], pairs[i + 1]);
    return m;
  }

  private static Map<String, Object> choiceOf(Object... pairs) {
    Map<String, Object> m = new HashMap<>(Map.of("sku", "", "label", "Original", "width", 200, "height", 300, "price", 100, "stock", 1));
    for (int i = 0; i < pairs.length; i += 2) m.put((String) pairs[i], pairs[i + 1]);
    return m;
  }

  @Test
  void aWorkFromDraftToTheWallAndBack() {
    Reply made = post(ANA, "/api/studio/works", fields("state", "live", "artistId", "ben-holt"));
    assertThat(made.status()).isEqualTo(201);
    var work = made.body().path("work");
    assertThat(work.path("id").asString()).isEqualTo("evening-tide");
    assertThat(work.path("state").asString()).isEqualTo("draft");
    assertThat(work.path("artistId").asString()).isEqualTo("ana-reed");
    assertThat(work.path("subjects").valueStream().map(s -> s.asString())).containsExactly("sea");
    assertThat(work.at("/choices/0/sku").asString()).isEqualTo("evening-tide-print");
    assertThat(work.path("publishedAt").isNull()).isTrue();
    assertThat(get("/api/works/evening-tide").status()).isEqualTo(404);
    assertThat(post(ANA, "/api/studio/works", fields()).body().at("/work/id").asString()).isEqualTo("evening-tide-2");

    Reply live = post(ANA, "/api/studio/works/evening-tide/state", Map.of("state", "live", "version", 1));
    long published = live.body().at("/work/publishedAt").asLong();
    assertThat(published).isPositive();
    assertThat(get("/api/works/evening-tide").status()).isEqualTo(200);
    assertThat(post(ANA, "/api/studio/works/evening-tide/state", Map.of("state", "hidden", "version", 1)).code()).isEqualTo("changed");
    assertThat(post(ANA, "/api/studio/works/evening-tide/state", Map.of("state", "hidden", "version", 2)).status()).isEqualTo(200);
    assertThat(get("/api/works/evening-tide").status()).isEqualTo(404);
    assertThat(post(ANA, "/api/studio/works/evening-tide/state", Map.of("state", "live", "version", 3)).body().at("/work/publishedAt").asLong()).isEqualTo(published);
    assertThat(post(ANA, "/api/studio/works/evening-tide/state", Map.of("state", "sold", "version", 4)).status()).isEqualTo(422);
  }

  @Test
  void goingLiveNeedsEverythingABuyerSees() {
    Reply made = post(ANA, "/api/studio/works", Map.of("title", "New", "kind", "drawing"));
    assertThat(made.status()).isEqualTo(201);
    String id = made.body().at("/work/id").asString();
    assertThat(id).isEqualTo("work");
    Reply live = post(ANA, "/api/studio/works/" + id + "/state", Map.of("state", "live", "version", 1));
    assertThat(live.status()).isEqualTo(422);
    assertThat(live.body().path("fields").propertyNames()).containsExactlyInAnyOrder("image", "alt", "words", "choices");
    // A work already on the wall can't lose what it needs to be there.
    assertThat(put(ANA, "/api/studio/works/quiet-harbor", fields("version", 1, "words", "", "choices", List.of())).body().path("fields").propertyNames())
        .containsExactlyInAnyOrder("words", "choices");
    assertThat(get("/api/works/quiet-harbor").body().at("/work/choices").size()).isEqualTo(2);
  }

  @Test
  void saysWhatIsWrongWithEveryField() {
    Reply bad = post(ANA, "/api/studio/works", fields("title", "x".repeat(121), "kind", "sculpture", "medium", "x".repeat(121), "year", 1200, "words", "x".repeat(2001),
        "image", "https://example.test/a.svg", "alt", "x".repeat(301), "width", -1, "height", 20_000, "feelings", List.of("angry"), "colors", java.util.Arrays.asList("blue", null),
        "subjects", List.of("x".repeat(41)), "choices", List.of(choiceOf("label", " ", "price", 0, "stock", -1, "width", 0, "edition", 0), choiceOf("price", 100_000_001, "stock", 3, "edition", 2))));
    assertThat(bad.status()).isEqualTo(422);
    assertThat(bad.code()).isEqualTo("check_fields");
    assertThat(bad.body().path("fields").propertyNames()).containsExactlyInAnyOrder("title", "kind", "medium", "year", "words", "image", "alt", "width", "height", "feelings", "colors",
        "subjects", "choices.0.label", "choices.0.price", "choices.0.stock", "choices.0.width", "choices.0.edition", "choices.1.price", "choices.1.edition");
    for (String image : List.of("art/../secret.svg", "art/a.svg?x", "/art/a.svg", "javascript:alert(1)", "pictures/" + "0".repeat(32) + ".jpg", "art/-.svg")) {
      assertThat(post(ANA, "/api/studio/works", fields("image", image)).body().path("fields").propertyNames()).as(image).containsExactly("image");
    }
    assertThat(post(ANA, "/api/studio/works", "{\"title\":\"A\",\"kind\":\"print\",\"choices\":[{\"label\":\"A\",\"price\":10.5}]}").status()).isEqualTo(422);
    assertThat(post(ANA, "/api/studio/works", "[]").status()).isEqualTo(422);
    assertThat(post(ANA, "/api/studio/works", fields("choices", java.util.Collections.nCopies(21, choiceOf()))).body().path("fields").propertyNames()).containsExactly("choices");
  }

  @Test
  void anOldCopyNeverOverwritesANewerOneOrASale() {
    Map<String, Object> original = choiceOf("sku", "quiet-harbor-original", "price", 15000, "stock", 1);
    Map<String, Object> print = choiceOf("sku", "quiet-harbor-print", "price", 3500, "stock", 10);
    // Two prints sell while the artist has the form open.
    holds.take("ORDER-1", List.of(new Holds.Wanted("quiet-harbor-print", 2)));
    Reply saved = put(ANA, "/api/studio/works/quiet-harbor", fields("version", 1, "choices", List.of(print, original, choiceOf("label", "Small print", "stock", 7))));
    assertThat(saved.status()).isEqualTo(200);
    assertThat(saved.body().at("/work/version").asInt()).isEqualTo(2);
    assertThat(saved.body().at("/work/state").asString()).isEqualTo("live");
    assertThat(saved.body().at("/work/choices").valueStream().map(c -> c.path("sku").asString() + " " + c.path("stock").asInt() + " " + c.path("price").asLong()))
        .containsExactly("quiet-harbor-print 8 3500", "quiet-harbor-original 1 15000", "quiet-harbor-small-print 7 100");
    assertThat(put(ANA, "/api/studio/works/quiet-harbor", fields("version", 1)).code()).isEqualTo("changed");
    assertThat(put(ANA, "/api/studio/works/quiet-harbor", fields()).code()).isEqualTo("changed");
    assertThat(put(ANA, "/api/studio/works/quiet-harbor", fields("version", 2, "choices", List.of(print, print))).status()).isEqualTo(422);
  }

  @Test
  void anOrderedChoiceStaysAndOthersCanGo() {
    Map<String, Object> print = choiceOf("sku", "quiet-harbor-print");
    Map<String, Object> original = choiceOf("sku", "quiet-harbor-original");
    holds.take("ORDER-1", List.of(new Holds.Wanted("quiet-harbor-print", 1)));
    Reply no = put(ANA, "/api/studio/works/quiet-harbor", fields("version", 1, "choices", List.of(original)));
    assertThat(no.status()).isEqualTo(409);
    assertThat(no.code()).isEqualTo("ordered");
    holds.keep("ORDER-1");
    holds.release("ORDER-1", null);
    assertThat(put(ANA, "/api/studio/works/quiet-harbor", fields("version", 1, "choices", List.of(original))).code()).isEqualTo("ordered");
    // One that was only ever in an unpaid order may go.
    holds.take("ORDER-2", List.of(new Holds.Wanted("quiet-harbor-original", 1)));
    holds.release("ORDER-2", null);
    assertThat(put(ANA, "/api/studio/works/quiet-harbor", fields("version", 1, "choices", List.of(print))).status()).isEqualTo(200);
    holds.release("ORDER-2", null);
    assertThat(db.sql("SELECT count(*) FROM choices WHERE work_id = 'quiet-harbor'").query(Integer.class).single()).isEqualTo(1);
  }

  @Test
  void removingAChoiceWhileSomeoneBuysIt() throws Exception {
    for (int round = 0; round < 15; round++) {
      start();
      Map<String, Object> onlyPrint = fields("version", 1, "choices", List.of(choiceOf("sku", "quiet-harbor-print")));
      List<Callable<Object>> race = List.of(
          () -> put(ANA, "/api/studio/works/quiet-harbor", onlyPrint).status(),
          () -> holds.take("ORDER-1", List.of(new Holds.Wanted("quiet-harbor-original", 1), new Holds.Wanted("quiet-harbor-print", 1))).problems().size());
      List<Object> ended = together(race);
      // Either it was sold and stays, or it was removed and can't be sold.
      assertThat(ended).isIn(List.of(409, 0), List.of(200, 1));
    }
  }

  @Test
  void stockMovesByAnAmountAndNeverBelowZero() throws Exception {
    assertThat(post(ANA, "/api/studio/stock", Map.of("sku", "quiet-harbor-print", "change", -4)).body().at("/work/choices/1/stock").asInt()).isEqualTo(6);
    Reply few = post(ANA, "/api/studio/stock", Map.of("sku", "quiet-harbor-print", "change", -7));
    assertThat(few.code()).isEqualTo("too_few");
    assertThat(post(ANA, "/api/studio/stock", Map.of("sku", "quiet-harbor-print", "change", 9999)).code()).isEqualTo("too_many");
    for (Object bad : List.of(Map.of("sku", "quiet-harbor-print", "change", 0), Map.of("sku", "quiet-harbor-print"), Map.of("sku", "quiet-harbor-print", "change", Integer.MIN_VALUE))) {
      assertThat(post(ANA, "/api/studio/stock", bad).status()).isEqualTo(422);
    }
    List<Callable<Integer>> all = new ArrayList<>();
    for (int i = 0; i < 20; i++) all.add(() -> post(ANA, "/api/studio/stock", Map.of("sku", "quiet-harbor-print", "change", -1)).status());
    assertThat(together(all).stream().filter(s -> s == 200)).hasSize(6);
    assertThat(stock("quiet-harbor-print")).isZero();
  }

  @Test
  void anArtistOnlyReachesTheirOwnThings() throws Exception {
    String picture = post(BEN, "/api/studio/pictures", Map.of("data", Base64.getEncoder().encodeToString(JpegTest.photo(8, 6)))).body().path("image").asString();
    record Try(HttpMethod method, String path, Object body) {}
    for (Try t : List.of(
        new Try(HttpMethod.GET, "/api/studio/works/red-kite", null),
        new Try(HttpMethod.PUT, "/api/studio/works/red-kite", fields("version", 1)),
        new Try(HttpMethod.POST, "/api/studio/works/red-kite/state", Map.of("state", "hidden", "version", 1)),
        new Try(HttpMethod.POST, "/api/studio/stock", Map.of("sku", "red-kite-original", "change", 1)))) {
      assertThat(call(t.method, t.path, ANA, t.body).status()).as(t.path).isEqualTo(404);
    }
    assertThat(get(ANA, "/api/studio/works").body().path("works").valueStream().map(w -> w.path("id").asString())).containsExactly("quiet-harbor");
    assertThat(get(BEN, "/api/studio/works").body().path("works").valueStream().map(w -> w.path("id").asString())).containsExactly("red-kite");

    // Another artist's sku or picture inside one's own work.
    assertThat(put(ANA, "/api/studio/works/quiet-harbor", fields("version", 1, "choices", List.of(choiceOf("sku", "red-kite-original", "price", 1)))).body().path("fields").propertyNames())
        .containsExactly("choices.0.sku");
    Reply copied = post(ANA, "/api/studio/works", fields("choices", List.of(choiceOf("sku", "red-kite-original", "price", 1))));
    assertThat(copied.body().at("/work/choices/0/sku").asString()).isEqualTo("evening-tide-original");
    assertThat(post(ANA, "/api/studio/works", fields("image", picture)).body().path("fields").propertyNames()).containsExactly("image");
    assertThat(post(BEN, "/api/studio/works", fields("image", picture)).status()).isEqualTo(201);

    // The page has no id to swap, and one in the body changes nothing.
    assertThat(get(ANA, "/api/studio/page").body().at("/artist/id").asString()).isEqualTo("ana-reed");
    assertThat(put(ANA, "/api/studio/page", Map.of("id", "ben-holt", "artistId", "ben-holt", "active", false, "name", "Ana R", "place", "Coast", "line", "Slow work.", "story", "One.\n\nTwo.", "version", 1))
        .body().at("/artist/active").asBoolean()).isTrue();
    assertThat(get("/api/artists/ben-holt").body().at("/artist/name").asString()).isEqualTo("Ben Holt");
    assertThat(get("/api/works/red-kite").body().at("/work/choices/0/price").asLong()).isEqualTo(9000);
    assertThat(stock("red-kite-original")).isEqualTo(5);
    assertThat(db.sql("SELECT version FROM works WHERE id = 'red-kite'").query(Integer.class).single()).isEqualTo(1);
  }

  @Test
  void everyStudioRouteNeedsAnArtist() {
    db.sql("INSERT INTO people VALUES ('gone@example.test', 'Gone', 'OWNER', NULL)").update();
    String stranger = token("gone@example.test");
    db.sql("DELETE FROM people WHERE email = 'gone@example.test'").update();
    record Try(HttpMethod method, String path, Object body) {}
    for (Try t : List.of(
        new Try(HttpMethod.GET, "/api/studio/works", null), new Try(HttpMethod.GET, "/api/studio/works/quiet-harbor", null), new Try(HttpMethod.POST, "/api/studio/works", fields()),
        new Try(HttpMethod.PUT, "/api/studio/works/quiet-harbor", fields("version", 1)), new Try(HttpMethod.POST, "/api/studio/works/quiet-harbor/state", Map.of("state", "hidden", "version", 1)),
        new Try(HttpMethod.POST, "/api/studio/stock", Map.of("sku", "quiet-harbor-print", "change", 1)), new Try(HttpMethod.POST, "/api/studio/draft", Map.of("words", "A small blue print")),
        new Try(HttpMethod.POST, "/api/studio/pictures", Map.of("data", "AAAA")), new Try(HttpMethod.GET, "/api/studio/page", null),
        new Try(HttpMethod.PUT, "/api/studio/page", Map.of("name", "X", "version", 1)))) {
      assertThat(call(t.method, t.path, OWNER, t.body).status()).as("owner " + t.path).isEqualTo(403);
      assertThat(call(t.method, t.path, null, t.body).status()).as("nobody " + t.path).isEqualTo(401);
      var known = mvc.method(t.method).uri(t.path).header("X-Service-Key", KEY).header("Authorization", "Bearer " + stranger)
          .contentType(org.springframework.http.MediaType.APPLICATION_JSON).content(json.writeValueAsString(t.body == null ? Map.of() : t.body)).exchange();
      assertThat(known.getResponse().getStatus()).as("stranger " + t.path).isEqualTo(403);
    }
    assertThat(stock("quiet-harbor-print")).isEqualTo(10);
  }

  @Test
  void picturesAreCleanedKeptAndLimited() throws Exception {
    String data = Base64.getEncoder().encodeToString(JpegTest.withNotes(JpegTest.photo(40, 30)));
    Reply saved = post(ANA, "/api/studio/pictures", Map.of("data", data));
    assertThat(saved.status()).isEqualTo(200);
    assertThat(saved.body().path("width").asInt()).isEqualTo(40);
    String image = saved.body().path("image").asString();
    assertThat(image).matches("pictures/[0-9a-f]{32}\\.jpg");
    assertThat(post(ANA, "/api/studio/pictures", Map.of("data", data)).body().path("image").asString()).isEqualTo(image);

    var picture = mvc.get().uri("/" + image).header("X-Service-Key", KEY).exchange().getResponse();
    assertThat(picture.getContentType()).isEqualTo("image/jpeg");
    assertThat(picture.getHeader("Cache-Control")).contains("max-age=31536000").contains("immutable").contains("public");
    assertThat(picture.getHeader("X-Content-Type-Options")).isEqualTo("nosniff");
    assertThat(new String(picture.getContentAsByteArray(), java.nio.charset.StandardCharsets.ISO_8859_1)).doesNotContain("Exif", "secret");
    assertThat(get("/pictures/" + "0".repeat(32) + ".jpg").status()).isEqualTo(404);
    assertThat(get("/pictures/x.jpg").status()).isEqualTo(404);

    for (String bad : List.of("", "not base64!", Base64.getEncoder().encodeToString("<svg onload=alert(1)>".getBytes()), Base64.getEncoder().encodeToString(new byte[700 * 1024 + 1]))) {
      assertThat(post(ANA, "/api/studio/pictures", Map.of("data", bad)).body().path("fields").propertyNames()).containsExactly("image");
    }

    db.sql("INSERT INTO pictures SELECT lpad(n::text, 32, '0'), 'ana-reed', '', 1, 1, TRUE, 0 FROM generate_series(1, 199) n").update();
    String another = Base64.getEncoder().encodeToString(JpegTest.photo(41, 30));
    assertThat(post(ANA, "/api/studio/pictures", Map.of("data", another)).code()).isEqualTo("too_many");
    assertThat(post(ANA, "/api/studio/pictures", Map.of("data", data)).status()).isEqualTo(200);
    assertThat(post(BEN, "/api/studio/pictures", Map.of("data", another)).status()).isEqualTo(200);
    // The first one was never used, so a day later its place is free again.
    clock.ahead(java.time.Duration.ofHours(25));
    assertThat(post(ANA, "/api/studio/pictures", Map.of("data", another)).status()).isEqualTo(200);
  }

  @Test
  void thePageIsTheArtistsOwn() {
    Reply saved = put(ANA, "/api/studio/page", Map.of("name", "Ana Reed", "place", "By the coast", "line", "Slow work.", "story", "I paint.\r\n\r\n\r\n\r\nDaily.", "version", 1));
    assertThat(saved.body().at("/artist/story").asString()).isEqualTo("I paint.\n\nDaily.");
    assertThat(get("/api/artists/ana-reed").body().at("/artist/line").asString()).isEqualTo("Slow work.");
    assertThat(put(ANA, "/api/studio/page", Map.of("name", "Ana", "version", 1)).code()).isEqualTo("changed");
    assertThat(put(ANA, "/api/studio/page", Map.of("name", "", "place", "x".repeat(81), "line", "x".repeat(161), "story", "x".repeat(5001), "version", 2)).body().path("fields").propertyNames())
        .containsExactlyInAnyOrder("name", "place", "line", "story");
  }
}
