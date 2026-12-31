package com.vinaykumarpatnaik.shops.gallery;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The whole service against a real PostgreSQL. It listens on a real port too, because it fetches the key that
 * checks sign-ins over HTTP, the way it does when it runs.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.DEFINED_PORT, properties = {
    "server.port=18181", "spring.datasource.url=jdbc:postgresql://127.0.0.1:5432/gallery_test", "shops.service-key=" + GalleryTest.KEY,
    "shops.holds.check-every=PT24H", "shops.first-owner.email=", "logging.structured.format.console="})
@ActiveProfiles("demo")
@AutoConfigureMockMvc
@Import(GalleryTest.Times.class)
abstract class GalleryTest {
  static final String KEY = "a-key-that-only-tests-know";
  static final String ANA = "ana@example.test";
  static final String BEN = "ben@example.test";
  static final String OWNER = "owner@example.test";

  @Autowired MockMvcTester mvc;
  @Autowired JdbcClient db;
  @Autowired JsonMapper json;
  @Autowired Holds holds;
  @Autowired Catalog catalog;
  @Autowired TestClock clock;

  static class TestClock extends Clock {
    private volatile Duration ahead = Duration.ZERO;

    void ahead(Duration by) { ahead = by; }

    @Override public ZoneId getZone() { return ZoneOffset.UTC; }

    @Override public Clock withZone(ZoneId zone) { return this; }

    @Override public Instant instant() { return Instant.now().plus(ahead); }
  }

  @TestConfiguration
  static class Times {
    @Bean @Primary TestClock testClock() { return new TestClock(); }
  }

  /** Two artists with one live work each, a closed artist, and the owner. */
  @BeforeEach
  void start() {
    clock.ahead(Duration.ZERO);
    db.sql("TRUNCATE holds, hold_lines, pictures, choices, works, people, artists").update();
    artist("ana-reed", "Ana Reed", true);
    artist("ben-holt", "Ben Holt", true);
    artist("cy-lund", "Cy Lund", false);
    db.sql("INSERT INTO people VALUES (:a, 'Ana Reed', 'ARTIST', 'ana-reed'), (:b, 'Ben Holt', 'ARTIST', 'ben-holt'), (:o, 'Olive Marsh', 'OWNER', NULL)")
        .param("a", ANA).param("b", BEN).param("o", OWNER).update();
    work("ana-reed", "quiet-harbor", "live", "{calm}", "{blue}", "{harbor}", 3);
    choice("quiet-harbor", "quiet-harbor-original", 1, 12000);
    choice("quiet-harbor", "quiet-harbor-print", 10, 3000);
    work("ben-holt", "red-kite", "live", "{playful}", "{red}", "{kite}", 2);
    choice("red-kite", "red-kite-original", 5, 9000);
    catalog.changed();
  }

  void artist(String id, String name, boolean active) {
    db.sql("INSERT INTO artists (id, name, active, created_at) VALUES (:id, :name, :active, 0)").param("id", id).param("name", name).param("active", active).update();
  }

  void work(String artist, String id, String state, String feelings, String colors, String subjects, long published) {
    db.sql("INSERT INTO works VALUES (:id, :artist, :title, 'painting', 'Oil on board', 2024, 'Made slowly.', :image, 'A painting', 300, 400, CAST(:f AS TEXT[]), CAST(:c AS TEXT[]), CAST(:s AS TEXT[]), :state, :at, 1, :at)")
        .param("id", id).param("artist", artist).param("title", id.replace('-', ' ')).param("image", "art/" + id + ".svg").param("f", feelings).param("c", colors)
        .param("s", subjects).param("state", state).param("at", published).update();
  }

  void choice(String work, String sku, int stock, long price) {
    db.sql("INSERT INTO choices VALUES (:sku, :work, (SELECT count(*) FROM choices WHERE work_id = :work), 'Original', 300, 400, :price, :stock, NULL)")
        .param("sku", sku).param("work", work).param("price", price).param("stock", stock).update();
  }

  int stock(String sku) { return db.sql("SELECT stock FROM choices WHERE sku = :sku").param("sku", sku).query(Integer.class).single(); }

  record Reply(int status, JsonNode body) {
    String code() { return body.path("code").asString(""); }
  }

  Reply get(String path) { return call(HttpMethod.GET, path, null, null); }

  Reply get(String as, String path) { return call(HttpMethod.GET, path, as, null); }

  Reply post(String path, Object body) { return call(HttpMethod.POST, path, null, body); }

  Reply post(String as, String path, Object body) { return call(HttpMethod.POST, path, as, body); }

  Reply put(String as, String path, Object body) { return call(HttpMethod.PUT, path, as, body); }

  /** @param as whose sign-in to use, by email; null for none */
  Reply call(HttpMethod method, String path, String as, Object body) {
    var request = mvc.method(method).uri(java.net.URI.create(path)).header("X-Service-Key", KEY);
    if (as != null) request.header("Authorization", "Bearer " + token(as));
    if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(body instanceof String s ? s : json.writeValueAsString(body));
    MvcTestResult result = request.exchange();
    byte[] bytes = result.getResponse().getContentAsByteArray();
    return new Reply(result.getResponse().getStatus(), bytes.length == 0 ? json.createObjectNode() : json.readTree(bytes));
  }

  String token(String email) { return post("/api/demo/sign-in", Map.of("email", email)).body().path("token").asString(); }

  /** Starts everything at the same moment and gives back what each one returned. Any failure fails the test. */
  static <T> List<T> together(List<Callable<T>> tasks) throws Exception {
    CountDownLatch go = new CountDownLatch(1);
    try (var threads = Executors.newVirtualThreadPerTaskExecutor()) {
      List<Future<T>> running = tasks.stream().map(t -> threads.submit(() -> { go.await(); return t.call(); })).toList();
      go.countDown();
      List<T> results = new ArrayList<>();
      for (Future<T> f : running) results.add(f.get());
      return results;
    }
  }
}
