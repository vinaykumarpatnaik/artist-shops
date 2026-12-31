package com.vinaykumarpatnaik.shops.orders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.JsonNode;

/** The gallery goes away at every point where it is needed. Neither a piece nor a cent may be lost. */
class OutageTest extends Running {
  @Autowired Gallery client;

  private int count(String table) { return db.sql("select count(*) from " + table).query(Integer.class).single(); }

  @Test
  void beforeTheHoldNothingHappensAtAll() {
    Map<String, Object> request = checkout("approve", "ferry", 1);
    gallery.away = "*";
    Reply r = post("/api/orders", request);
    assertThat(r.status()).isEqualTo(503);
    assertThat(r.at("/message").asString()).isEqualTo("We can't reach the gallery right now, so nothing was ordered or charged. Try again in a minute.");
    assertThat(post("/api/quote", Map.of("lines", lines("ferry", 1))).status()).isEqualTo(503);
    assertThat(count("orders") + count("checkouts") + count("practice_payments")).isZero();
    gallery.away = "";
    settled();
    assertThat(gallery.stock("ferry")).isEqualTo(1);
    assertThat(post("/api/orders", request).status()).isEqualTo(201);
  }

  @Test
  void aHoldWhoseAnswerGotLostIsGivenBack() {
    Map<String, Object> request = checkout("approve", "ferry", 1);
    gallery.mute = "hold";
    assertThat(post("/api/orders", request).status()).isEqualTo(503);
    assertThat(count("orders") + count("practice_payments")).isZero();
    settled();
    assertThat(gallery.holds).hasSize(1);
    assertThat(gallery.stock("ferry")).isEqualTo(1);
    gallery.mute = "";
    assertThat(post("/api/orders", request).status()).isEqualTo(201);
  }

  @Test
  void anAnswerThatIsTooSlowCountsAsNone() {
    Map<String, Object> request = checkout("approve", "ferry", 1);
    gallery.afterHold = () -> { try { Thread.sleep(3_500); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } };
    long start = System.nanoTime();
    assertThat(post("/api/orders", request).status()).isEqualTo(503);
    assertThat(Duration.ofNanos(System.nanoTime() - start)).isBetween(Duration.ofMillis(2_900), Duration.ofSeconds(5));
    gallery.afterHold = () -> {};
    settled();
    assertThat(gallery.stock("ferry")).isEqualTo(1);
  }

  @Test
  void afterTheHoldTheOrderGoesThroughAndIsKeptLater() {
    Map<String, Object> request = checkout("approve", "ferry", 1);
    gallery.afterHold = () -> gallery.away = "*";
    Reply r = post("/api/orders", request);
    assertThat(r.status()).isEqualTo(201);
    assertThat(r.at("/order/state").asString()).isEqualTo("paid");
    for (int i = 0; i < 5; i++) { courier.deliver(); clock.add(Duration.ofSeconds(3)); }
    String id = r.at("/order/id").asString();
    assertThat(gallery.holds.get(id).state).isEqualTo("held");
    assertThat(count("outbox")).isEqualTo(1);
    gallery.away = "";
    settled();
    assertThat(gallery.holds.get(id).state).isEqualTo("kept");
    assertThat(gallery.stock("ferry")).isZero();
  }

  @Test
  void repeatedKeepsAndReleasesCountOnce() {
    Placed p = place("approve", "ferry", 1, "owl", 1);
    settled();
    gallery.mute = "keep release";
    Placed q = place("approve", "tide", 3);
    settledWhileMute(q);
    post("/api/orders/" + p.id() + "/cancel", Map.of(), p.key());
    settledWhileMute(p);
    gallery.mute = "";
    settled();
    assertThat(gallery.stock("ferry")).isEqualTo(1);
    assertThat(gallery.stock("owl")).isEqualTo(2);
    assertThat(gallery.stock("tide")).isEqualTo(7);
    assertThat(order(q).at("/state").asString()).isEqualTo("paid");
  }

  /** The gallery does what it is told, twice, and both answers get lost. */
  private void settledWhileMute(Placed p) {
    int before = gallery.calls.size();
    await().until(() -> { courier.deliver(); clock.add(Duration.ofSeconds(2)); return gallery.calls.size() >= before + 2; });
    assertThat(count("outbox")).isGreaterThan(0);
  }

  @Test
  void aCancelledOrderGivesItsStockBackOnceTheGalleryIsThere() {
    Placed p = place("approve", "ferry", 1);
    settled();
    gallery.away = "*";
    JsonNode o = post("/api/orders/" + p.id() + "/cancel", Map.of(), p.key()).at("/order");
    assertThat(o.at("/state").asString()).isEqualTo("cancelled");
    // The money doesn't wait for the gallery.
    await().until(() -> { courier.deliver(); return count("practice_refunds") == 1; });
    assertThat(gallery.stock("ferry")).isZero();
    gallery.away = "";
    settled();
    assertThat(gallery.stock("ferry")).isEqualTo(1);
  }

  @Test
  void aSaleTheGalleryCouldNotKeepIsPaidBack() {
    Map<String, Object> request = checkout("approve", "ferry", 1, "owl", 1);
    gallery.afterHold = () -> gallery.away = "keep";
    Reply r = post("/api/orders", request);
    Placed p = new Placed(r.at("/order/id").asString(), r.at("/access").asString());
    // While the gallery can't be reached, one artist is quick and posts the work. The hold runs out meanwhile.
    take(TOMAS, p.id() + "-2", "pack", "send");
    gallery.expireHolds();
    assertThat(gallery.stock("ferry")).isEqualTo(1);
    gallery.away = "";
    settled();
    JsonNode o = order(p);
    assertThat(o.at("/parcels/0/state").asString()).isEqualTo("cancelled");
    assertThat(o.at("/parcels/0/refunded")).isEqualTo(o.at("/parcels/0/total"));
    assertThat(o.at("/parcels/0/events").valueStream().toList().getLast().at("/note").asString()).contains("could no longer hold", "given back");
    assertThat(o.at("/parcels/1/state").asString()).isEqualTo("sent");
    assertThat(o.at("/parcels/1/refunded").asLong()).isZero();
    assertThat(o.at("/state").asString()).isEqualTo("paid");
    assertThat(gallery.stock("ferry")).isEqualTo(1);
  }

  @Test
  void whenTheHoldIsLostAWholeOrderIsCancelled() {
    gallery.afterHold = () -> gallery.away = "keep";
    Placed p = place("approve", "ferry", 1);
    gallery.expireHolds();
    gallery.away = "";
    settled();
    JsonNode o = order(p);
    assertThat(o.at("/state").asString()).isEqualTo("cancelled");
    assertThat(o.at("/refunded")).isEqualTo(o.at("/total"));
  }

  @Test
  void triesGetFurtherApart() {
    gallery.afterHold = () -> gallery.away = "*";
    place("approve", "ferry", 1);
    await().until(() -> db.sql("select attempts from outbox where due_at < :lease").param("lease", clock.millis() + 30_000)
        .query(Integer.class).optional().orElse(0) == 1);
    long wait = 2_000;
    for (int i = 0; i < 10; i++) {
      assertThat(db.sql("select due_at from outbox").query(Long.class).single() - clock.millis()).isEqualTo(Math.min(wait, 300_000));
      clock.add(Duration.ofMillis(Math.min(wait, 300_000)));
      courier.deliver();
      wait *= 2;
    }
  }

  @Test
  void whileTheGalleryIsAwayNobodyNewGetsInAndLastSettingsStay() {
    assertThat(get("/api/studio/parcels", as(MIRA)).status()).isEqualTo(200);
    gallery.away = "*";
    assertThat(get("/api/studio/sales", as(MIRA)).status()).isEqualTo(200);
    clock.add(Duration.ofSeconds(31));
    Reply r = get("/api/studio/parcels", as(MIRA));
    assertThat(r.status()).isEqualTo(503);
    assertThat(r.body().has("items")).isFalse();
    assertThatThrownBy(() -> new GallerySettings(client, clock).now()).isInstanceOf(Gallery.Away.class);
  }

  @Test
  void aPersonWhoIsRemovedIsOutWithinHalfAMinute() {
    assertThat(get("/api/studio/parcels", as(MIRA)).status()).isEqualTo(200);
    gallery.people.remove(MIRA);
    clock.add(Duration.ofSeconds(30));
    assertThat(get("/api/studio/parcels", as(MIRA)).status()).isEqualTo(403);
  }

  @Test
  void oneRefusedJobDoesNotHoldUpTheOthers() {
    Placed refused = place("approve", "ferry", 1), fine = place("approve", "owl", 1);
    settled();
    gallery.refuse = refused.id();
    for (Placed p : List.of(refused, fine)) post("/api/orders/" + p.id() + "/cancel", Map.of(), p.key());
    await().until(() -> { courier.deliver(); return gallery.stock("owl") == 2; });
    assertThat(gallery.stock("ferry")).isZero();
    gallery.refuse = "";
    settled();
    assertThat(gallery.stock("ferry")).isEqualTo(1);
  }

  @Test
  void severalCouriersDeliverEachJobOnce() {
    gallery.away = "keep";
    for (int i = 0; i < 5; i++) place("approve", "tide", 1);
    // Every first try has failed and nobody is at work anymore.
    await().until(() -> db.sql("select count(*) from outbox where attempts > 0 and due_at < :lease").param("lease", clock.millis() + 30_000).query(Integer.class).single() == 5);
    gallery.away = "";
    clock.add(Duration.ofMinutes(10));
    gallery.calls.clear();
    atOnce(8, () -> { courier.deliver(); return true; });
    settled();
    assertThat(gallery.calls.stream().filter("keep"::equals)).hasSize(5);
    assertThat(List.copyOf(gallery.holds.values())).allMatch(h -> h.state.equals("kept"));
  }
}
