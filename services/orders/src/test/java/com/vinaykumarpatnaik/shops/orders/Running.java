package com.vinaykumarpatnaik.shops.orders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.ThrowableProxyUtil;
import ch.qos.logback.core.AppenderBase;
import com.vinaykumarpatnaik.shops.orders.Shapes.Pay;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The whole service over real HTTP, on a real PostgreSQL, with a stub gallery and a clock that tests move.
 * After every test the books of the service, the gallery and the payment provider must agree,
 * and nothing about the buyer may have been logged.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(Running.Parts.class)
abstract class Running {
  static final StubGallery gallery = new StubGallery(0);
  static final String NAME = "Zelda Quillfeather", EMAIL = "zelda.quillfeather@example.com", STREET = "77 Marmalade Row", CITY = "Sprocketville", NOTE = "Beware of the heron";
  static final List<String> PRIVATE = List.of("quillfeather", "marmalade", "sprocketville", "heron", "mira@example.com");
  static final Instant START = Instant.parse("2026-06-15T18:00:00Z");

  static class TestClock extends Clock {
    volatile Instant now = START;

    @Override public ZoneId getZone() { return ZoneOffset.UTC; }

    @Override public Clock withZone(ZoneId zone) { return this; }

    @Override public Instant instant() { return now; }

    void add(Duration d) { now = now.plus(d); }
  }

  /** The practice provider, with room for a test to step in just before or after it answers. */
  static class WatchedPayments implements Payments {
    final PracticePayments real;
    volatile Runnable beforeStart = () -> {}, afterConfirm = () -> {};

    WatchedPayments(PracticePayments real) { this.real = real; }

    @Override public Answer start(String key, long amount, String currency, Pay pay) {
      beforeStart.run();
      return real.start(key, amount, currency, pay);
    }

    @Override public Answer confirm(String key, boolean accept) {
      Answer a = real.confirm(key, accept);
      if (accept) afterConfirm.run();
      return a;
    }

    @Override public void refund(String key, String refundKey, long amount) { real.refund(key, refundKey, amount); }
  }

  @TestConfiguration
  static class Parts {
    @Bean @Primary TestClock testClock() { return new TestClock(); }

    @Bean @Primary WatchedPayments watchedPayments(PracticePayments real) { return new WatchedPayments(real); }

    @Bean FlywayMigrationStrategy startEmpty() { return f -> { f.clean(); f.migrate(); }; }
  }

  @DynamicPropertySource
  static void settings(DynamicPropertyRegistry r) {
    r.add("DB_URL", () -> "jdbc:postgresql://127.0.0.1:5432/orders_test");
    r.add("DB_USER", () -> "shops");
    r.add("DB_PASSWORD", () -> "shops");
    r.add("SERVICE_KEY", () -> StubGallery.KEY);
    r.add("AUTH_JWKS_URI", () -> gallery.url() + "/internal/jwks");
    r.add("AUTH_ISSUER", () -> StubGallery.ISSUER);
    r.add("AUTH_AUDIENCE", () -> StubGallery.AUDIENCE);
    r.add("GALLERY_URL", gallery::url);
    r.add("ORDER_SECRET", () -> "test-order-secret-0123456789-0123456789");
    r.add("shops.orders.jobs", () -> "false");
    r.add("spring.flyway.clean-disabled", () -> "false");
  }

  record Reply(int status, JsonNode body) {
    String code() { return body.path("code").asString(""); }

    JsonNode at(String pointer) { return body.at(pointer); }
  }

  static final class LogLines extends AppenderBase<ILoggingEvent> {
    final List<String> lines = new ArrayList<>();

    @Override protected synchronized void append(ILoggingEvent e) {
      lines.add(e.getFormattedMessage() + (e.getThrowableProxy() == null ? "" : ThrowableProxyUtil.asString(e.getThrowableProxy())) + e.getKeyValuePairs());
    }

    synchronized List<String> all() { return List.copyOf(lines); }
  }

  @LocalServerPort int port;
  @Autowired JdbcClient db;
  @Autowired TestClock clock;
  @Autowired WatchedPayments payments;
  @Autowired Courier courier;
  @Autowired Jobs jobs;
  @Autowired OrderDesk desk;
  @Autowired OrderBook book;

  final JsonMapper json = JsonMapper.builder().build();
  final HttpClient http = HttpClient.newHttpClient();
  final LogLines log = new LogLines();

  @BeforeEach
  void fresh() {
    settled();
    db.sql("truncate checkouts, orders, parcels, parcel_lines, parcel_events, outbox, practice_payments, practice_refunds").update();
    // Jumps past every cache of the test before, on the same time of day.
    clock.now = clock.now.isAfter(START.plus(Duration.ofDays(1))) ? START : clock.now.plus(Duration.ofMinutes(5));
    gallery.reset();
    gallery.sell("ferry", "Night ferry", "mira", 12_000, 1);
    gallery.sell("tide", "Low tide", "mira", 4_500, 10);
    gallery.sell("owl", "Paper owl", "tomas", 6_000, 2);
    payments.beforeStart = () -> {};
    payments.afterConfirm = () -> {};
    log.setContext((ch.qos.logback.classic.LoggerContext) LoggerFactory.getILoggerFactory());
    log.start();
    root().addAppender(log);
  }

  @AfterEach
  void booksAgreeAndLogsAreClean() {
    gallery.away = "";
    gallery.mute = "";
    gallery.refuse = "";
    settled();
    root().detachAppender(log);
    for (String line : log.all()) assertThat(line.toLowerCase()).doesNotContain(PRIVATE);

    // Money: what the provider took and gave back is what the orders say.
    Map<String, Long> took = sums("select key, amount from practice_payments where state = 'approved'");
    assertThat(sums("select o.id, sum(p.total) from orders o join parcels p on p.order_id = o.id where o.paid_at is not null group by 1")).isEqualTo(took);
    assertThat(sums("select order_id, sum(refunded) from parcels group by 1 having sum(refunded) > 0")).isEqualTo(sums("select payment, sum(amount) from practice_refunds group by 1"));
    assertThat(db.sql("select count(*) from parcels p join orders o on o.id = p.order_id where o.paid_at is not null and p.state = 'cancelled' and p.refunded <> p.total")
        .query(Integer.class).single()).isZero();
    // Stock: whatever the gallery still holds or has sold belongs to a parcel that is not cancelled. Returns are checked in their own test.
    gallery.holds.forEach((id, h) -> h.lines.keySet().forEach(sku -> assertThat(db.sql("""
        select count(*) from parcel_lines l join parcels p on p.id = l.parcel_id where p.order_id = :id and l.sku = :sku and p.state <> 'cancelled'""")
        .param("id", id).param("sku", sku).query(Integer.class).single()).as("hold %s of %s", id, sku).isEqualTo(1)));
  }

  private Map<String, Long> sums(String sql) {
    Map<String, Long> all = new LinkedHashMap<>();
    db.sql(sql + " order by 1").query(r -> { all.put(r.getString(1), r.getLong(2)); });
    return all;
  }

  private static ch.qos.logback.classic.Logger root() { return (ch.qos.logback.classic.Logger) LoggerFactory.getLogger("ROOT"); }

  /** Turns the clock until everything in the outbox was delivered. */
  void settled() {
    await().atMost(Duration.ofSeconds(20)).pollInterval(Duration.ofMillis(20)).until(() -> {
      courier.deliver();
      if (waiting() == 0) return true;
      clock.add(Duration.ofSeconds(1));
      return false;
    });
  }

  int waiting() { return db.sql("select count(*) from outbox").query(Integer.class).single(); }

  // Talking to the service

  Reply send(String method, String path, Object body, String... headers) {
    HttpRequest.Builder r = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).header("X-Service-Key", StubGallery.KEY);
    for (int i = 0; i < headers.length; i += 2) r.header(headers[i], headers[i + 1]);
    if (body != null) r.header("Content-Type", "application/json");
    r.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body instanceof String s ? s : json.writeValueAsString(body)));
    try {
      HttpResponse<String> got = http.send(r.build(), HttpResponse.BodyHandlers.ofString());
      return new Reply(got.statusCode(), got.body().isBlank() ? json.createObjectNode() : json.readTree(got.body()));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  Reply get(String path, String... headers) { return send("GET", path, null, headers); }

  Reply post(String path, Object body, String... headers) { return send("POST", path, body, headers); }

  static String[] as(String email) { return new String[] {"Authorization", "Bearer " + gallery.token(email)}; }

  static final String MIRA = "mira@example.com", TOMAS = "tomas@example.com", OWNER = "owner@example.com";

  static List<Map<String, Object>> lines(Object... skuAndQty) {
    List<Map<String, Object>> all = new ArrayList<>();
    for (int i = 0; i < skuAndQty.length; i += 2) all.add(Map.of("sku", skuAndQty[i], "qty", skuAndQty[i + 1]));
    return all;
  }

  long total(List<Map<String, Object>> lines) { return post("/api/quote", Map.of("lines", lines, "delivery", "post")).at("/total").asLong(); }

  Map<String, Object> checkout(String pay, Object... skuAndQty) { return checkoutFor(total(lines(skuAndQty)), pay, skuAndQty); }

  static Map<String, Object> checkoutFor(long total, String pay, Object... skuAndQty) {
    Map<String, Object> r = new LinkedHashMap<>();
    r.put("key", UUID.randomUUID().toString());
    r.put("lines", lines(skuAndQty));
    r.put("delivery", "post");
    r.put("customer", Map.of("name", NAME, "email", EMAIL, "note", NOTE,
        "address", Map.of("street", STREET, "more", "", "city", CITY, "region", "CA", "postcode", "90001", "country", "US")));
    r.put("total", total);
    r.put("pay", pay);
    return r;
  }

  record Placed(String id, String access) {
    String[] key() { return new String[] {"X-Order-Key", access}; }
  }

  Placed place(String pay, Object... skuAndQty) {
    Reply r = post("/api/orders", checkout(pay, skuAndQty));
    assertThat(r.status()).as(r.body().toString()).isEqualTo(201);
    return new Placed(r.at("/order/id").asString(), r.at("/access").asString());
  }

  JsonNode order(Placed p) { return get("/api/orders/" + p.id(), p.key()).at("/order"); }

  Reply step(String email, String parcel, String step, int version) { return post("/api/studio/parcels/" + parcel + "/step", Map.of("step", step, "version", version), as(email)); }

  /** Takes a new parcel to the given state, one step at a time. */
  void take(String email, String parcel, String... steps) {
    for (String s : steps) {
      int version = get("/api/studio/parcels/" + parcel, as(email)).at("/parcel/version").asInt();
      assertThat(step(email, parcel, s, version).status()).isEqualTo(200);
    }
  }

  /** Runs the same thing many times at the same moment. */
  static <T> List<T> atOnce(int times, Callable<T> what) {
    CountDownLatch start = new CountDownLatch(1);
    try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
      List<Future<T>> all = new ArrayList<>();
      for (int i = 0; i < times; i++) all.add(pool.submit(() -> { start.await(); return what.call(); }));
      start.countDown();
      List<T> answers = new ArrayList<>();
      for (Future<T> f : all) answers.add(f.get());
      return answers;
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }
}
