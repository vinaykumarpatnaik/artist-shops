package com.vinaykumarpatnaik.shops.gallery;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;

class ShopTest extends GalleryTest {
  @Autowired DemoData demo;

  @Test
  void settingsAreWhatTheFrontEndExpects() {
    var s = get("/api/settings").body();
    assertThat(s.propertyNames()).containsExactlyInAnyOrder("name", "demo", "currency", "locale", "timeZone", "countries", "delivery", "taxName", "taxRate", "maxLines", "maxEach", "credit");
    assertThat(s.path("demo").asBoolean()).isTrue();
    assertThat(s.at("/delivery/0")).isEqualTo(json.readTree("{\"id\":\"post\",\"name\":\"Tracked post\",\"note\":\"3 to 6 days\",\"price\":900,\"freeFrom\":15000,\"address\":true}"));
    assertThat(s.at("/delivery/2/freeFrom").isNull()).isTrue();
  }

  @Test
  void refusesAnyoneWithoutTheServiceKey() {
    for (String path : List.of("/api/settings", "/api/works", "/internal/people/" + ANA, "/pictures/x.jpg", "/api/demo/people")) {
      assertThat(mvc.get().uri(path)).as(path).hasStatus(403);
      assertThat(mvc.get().uri(path).header("X-Service-Key", KEY + "x")).as(path).hasStatus(403);
    }
    assertThat(mvc.get().uri("/actuator/health")).hasStatusOk();
    assertThat(get("/actuator/env").status()).isIn(401, 403, 404);
    assertThat(mvc.get().uri("/internal/jwks")).hasStatusOk().bodyText().contains("\"RSA\"").doesNotContain("\"d\"", "\"p\"");
  }

  @Test
  void findsWorksAndIgnoresWhatItDoesNotKnow() {
    var all = get("/api/works").body();
    assertThat(all.path("total").asInt()).isEqualTo(2);
    assertThat(all.propertyNames()).containsExactlyInAnyOrder("total", "page", "pages", "results", "understood", "ignored");
    assertThat(get("/api/works?feeling=calm").body().at("/results/0/work/id").asString()).isEqualTo("quiet-harbor");
    assertThat(get("/api/works?feeling=calm").body().path("total").asInt()).isEqualTo(1);
    assertThat(get("/api/works?artist=ben-holt").body().path("total").asInt()).isEqualTo(1);
    assertThat(get("/api/works?color=red&kind=painting&max=9000&available=1&sort=price-up").body().path("total").asInt()).isEqualTo(1);
    Reply odd = get("/api/works?feeling=angry&feeling=&size=huge&max=lots&kind=boat&color=beige&artist=nobody&available=yes&sort=worst&page=-3&page=x&extra=1");
    assertThat(odd.status()).isEqualTo(200);
    assertThat(odd.body().path("total").asInt()).isEqualTo(2);
    Reply blue = get("/api/works?q=something%20calm%20and%20blue");
    assertThat(blue.body().at("/results/0/work/id").asString()).isEqualTo("quiet-harbor");
    assertThat(blue.body().at("/results/0/why").asString()).isNotBlank();
    assertThat(blue.body().path("understood").size()).isPositive();
    for (String q : List.of("%00", "%25%27%22%3Cscript%3E", "a".repeat(3000), "&page=99999999999999999999", "&page=9999999")) assertThat(get("/api/works?q=" + q).status()).as(q).isEqualTo(200);
  }

  @Test
  void showsSalesAtOnce() {
    assertThat(get("/api/works?artist=ana-reed").body().at("/results/0/work/choices/0/stock").asInt()).isEqualTo(1);
    holds.take("ORDER-1", List.of(new Holds.Wanted("quiet-harbor-original", 1)));
    assertThat(get("/api/works?artist=ana-reed").body().at("/results/0/work/choices/0/stock").asInt()).isZero();
  }

  @Test
  void aWorkComesWithItsArtistAndNeighbors() {
    work("ana-reed", "still-harbor", "live", "{calm}", "{blue}", "{harbor}", 9);
    choice("still-harbor", "still-harbor-1", 1, 100);
    work("ana-reed", "hidden-harbor", "hidden", "{calm}", "{blue}", "{harbor}", 9);
    catalog.changed();
    var page = get("/api/works/quiet-harbor").body();
    assertThat(page.at("/artist/id").asString()).isEqualTo("ana-reed");
    assertThat(page.path("more").valueStream().map(w -> w.path("id").asString())).containsExactly("still-harbor");
    assertThat(page.path("alike").valueStream().map(w -> w.path("id").asString())).doesNotContain("quiet-harbor", "still-harbor", "hidden-harbor");
    for (String id : List.of("hidden-harbor", "nope", "UPPER", "a%00b", "a%20b", "..%2F")) assertThat(get("/api/works/" + id).status()).as(id).isIn(404, 400);
    var listed = get("/api/artists").body().at("/artists/0");
    assertThat(listed.path("live").asInt()).isEqualTo(2);
    assertThat(listed.path("images").get(0).asString()).isEqualTo("art/still-harbor.svg");
    assertThat(listed.path("name").asString()).isEqualTo("Ana Reed");
  }

  @Test
  void tellsTheOrdersServiceWhoSomeoneIs() {
    assertThat(get("/internal/people/" + ANA.toUpperCase()).body()).isEqualTo(json.readTree("{\"email\":\"ana@example.test\",\"name\":\"Ana Reed\",\"role\":\"ARTIST\",\"artistId\":\"ana-reed\"}"));
    assertThat(get("/internal/people/nobody@example.test").code()).isEqualTo("not_found");
  }

  @Test
  void theDemoSignsInItsPeopleOnly() {
    assertThat(get("/api/demo/people").body().path("people").size()).isEqualTo(3);
    assertThat(post("/api/demo/sign-in", Map.of("email", "nobody@example.test")).status()).isEqualTo(404);
    assertThat(post("/api/demo/sign-in", Map.of()).status()).isEqualTo(404);
    String token = token(ANA);
    // Changing who the token is for breaks its signature.
    String[] parts = token.split("\\.");
    String claims = new String(java.util.Base64.getUrlDecoder().decode(parts[1])).replace(ANA, OWNER);
    String forged = parts[0] + "." + java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(claims.getBytes()) + "." + parts[2];
    assertThat(mvc.get().uri("/api/office/me").header("X-Service-Key", KEY).header("Authorization", "Bearer " + forged)).hasStatus(401);
  }

  @Test
  void loadsTheDemoOnceAndOnlyIntoAnEmptyGallery() throws Exception {
    demo.load(new ClassPathResource("small-demo.json"));
    assertThat(get("/api/artists/demo-artist").status()).isEqualTo(404);
    db.sql("TRUNCATE holds, hold_lines, pictures, choices, works, people, artists").update();
    demo.load(new ClassPathResource("small-demo.json"));
    demo.load(new ClassPathResource("small-demo.json"));
    demo.load(new ClassPathResource("not-there.json"));
    var works = get("/api/artists/demo-artist").body().path("works");
    assertThat(works.size()).isEqualTo(1);
    assertThat(works.at("/0/choices").size()).isEqualTo(2);
    assertThat(works.at("/0/artistName").asString()).isEqualTo("Demo Artist");
    assertThat(get("demo.artist@example.test", "/api/studio/works").body().path("works").size()).isEqualTo(2);
    assertThat(get("demo.owner@example.test", "/api/office/me").body().path("role").asString()).isEqualTo("owner");
  }

  @Test
  void draftsAListingFromTheArtistsWords() {
    Reply draft = post(ANA, "/api/studio/draft", Map.of("words", "Quiet Lake, a calm blue painting, 12 by 16 inches, 2024"));
    assertThat(draft.status()).isEqualTo(200);
    assertThat(draft.body().propertyNames()).containsExactlyInAnyOrder("work", "from", "missing");
    assertThat(draft.body().at("/work/kind").asString()).isEqualTo("painting");
    assertThat(post(ANA, "/api/studio/draft", Map.of("words", " ")).status()).isEqualTo(422);
    assertThat(post(ANA, "/api/studio/draft", Map.of("words", "x".repeat(2001))).status()).isEqualTo(422);
  }
}
