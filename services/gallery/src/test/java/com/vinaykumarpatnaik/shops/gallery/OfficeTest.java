package com.vinaykumarpatnaik.shops.gallery;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class OfficeTest extends GalleryTest {
  @Test
  void onlyTheOwnerGetsIn() {
    for (String who : Arrays.asList(ANA, null)) {
      int expected = who == null ? 401 : 403;
      assertThat(get(who, "/api/office/artists").status()).isEqualTo(expected);
      assertThat(post(who, "/api/office/artists", Map.of("name", "Mine", "people", List.of())).status()).isEqualTo(expected);
      assertThat(put(who, "/api/office/artists/ana-reed", Map.of("name", "Ana", "active", true, "people", List.of(ANA), "version", 1)).status()).isEqualTo(expected);
    }
    assertThat(get(OWNER, "/api/office/me").body().path("role").asString()).isEqualTo("owner");
    assertThat(get(ANA, "/api/studio/me").body().path("artistId").asString()).isEqualTo("ana-reed");
  }

  @Test
  void addsAnArtistWhoCanThenSignIn() {
    Reply made = post(OWNER, "/api/office/artists", Map.of("name", "Iñes O'Dell", "place", "Hill Town", "people", List.of(" Ines@Example.test ", "")));
    assertThat(made.status()).isEqualTo(201);
    assertThat(made.body().at("/artist/id").asString()).isEqualTo("ines-odell");
    assertThat(get("ines@example.test", "/api/studio/page").body().at("/artist/name").asString()).isEqualTo("Iñes O'Dell");
    assertThat(post(OWNER, "/api/office/artists", Map.of("name", "Ines Odell", "people", List.of())).body().at("/artist/id").asString()).isEqualTo("ines-odell-2");
    var listed = get(OWNER, "/api/office/artists").body().path("artists").valueStream().filter(a -> a.path("id").asString().equals("ines-odell")).findFirst().orElseThrow();
    assertThat(listed.path("people").get(0).asString()).isEqualTo("ines@example.test");
    assertThat(listed.path("live").asInt()).isZero();
    assertThat(listed.path("active").asBoolean()).isTrue();
  }

  @Test
  void anAddressOpensOnePlaceOnly() {
    int before = get(OWNER, "/api/office/artists").body().path("artists").size();
    for (String taken : List.of(BEN, OWNER)) {
      assertThat(post(OWNER, "/api/office/artists", Map.of("name", "Dora", "people", List.of(taken))).body().path("fields").propertyNames()).containsExactly("people");
      assertThat(put(OWNER, "/api/office/artists/ana-reed", Map.of("name", "Ana", "active", true, "people", List.of(taken), "version", 1)).status()).isEqualTo(422);
    }
    assertThat(get(OWNER, "/api/office/artists").body().path("artists").size()).isEqualTo(before);
    assertThat(get(ANA, "/api/studio/me").status()).isEqualTo(200);
    assertThat(post(OWNER, "/api/office/artists", Map.of("name", " ", "people", List.of("nobody"))).body().path("fields").propertyNames()).containsExactlyInAnyOrder("name", "people");
  }

  @Test
  void closingAnArtistTakesTheirWorkDown() {
    String ana = token(ANA);
    assertThat(get("/api/artists").body().path("artists").valueStream().map(a -> a.path("id").asString())).containsExactly("ana-reed", "ben-holt");
    assertThat(put(OWNER, "/api/office/artists/ana-reed", Map.of("name", "Ana Reed", "place", "", "active", false, "people", List.of("new@example.test"), "version", 1)).status()).isEqualTo(200);
    assertThat(get("/api/artists").body().path("artists").valueStream().map(a -> a.path("id").asString())).containsExactly("ben-holt");
    assertThat(get("/api/artists/ana-reed").status()).isEqualTo(404);
    assertThat(get("/api/works/quiet-harbor").status()).isEqualTo(404);
    assertThat(post("/internal/prices", Map.of("skus", List.of("quiet-harbor-print"))).body().path("lines").size()).isZero();
    // Someone taken off the list is out at once, even with a sign-in that would last for hours.
    assertThat(mvc.get().uri("/api/studio/works").header("X-Service-Key", KEY).header("Authorization", "Bearer " + ana)).hasStatus(403);
    assertThat(get("new@example.test", "/api/studio/works").status()).isEqualTo(200);
    assertThat(put(OWNER, "/api/office/artists/ana-reed", Map.of("name", "Ana Reed", "active", true, "people", List.of(), "version", 1)).code()).isEqualTo("changed");
    assertThat(put(OWNER, "/api/office/artists/nobody-here", Map.of("name", "A", "active", true, "people", List.of(), "version", 1)).status()).isEqualTo(404);
  }
}
