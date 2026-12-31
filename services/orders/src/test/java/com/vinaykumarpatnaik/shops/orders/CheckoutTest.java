package com.vinaykumarpatnaik.shops.orders;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.JsonNode;

class CheckoutTest extends Running {
  @Autowired Gallery galleryClient;

  @Test
  void anOrderForTwoArtistsHoldsOneParcelEach() {
    Placed p = place("approve", "ferry", 1, "owl", 2, "tide", 1);
    JsonNode o = order(p);
    assertThat(p.id()).matches("[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}");
    assertThat(o.at("/state").asString()).isEqualTo("paid");
    assertThat(o.at("/parcels/0/id").asString()).isEqualTo(p.id() + "-1");
    assertThat(o.at("/parcels/0/artistId").asString()).isEqualTo("mira");
    assertThat(o.at("/parcels/0/lines").size()).isEqualTo(2);
    assertThat(o.at("/parcels/1/artistId").asString()).isEqualTo("tomas");
    assertThat(o.at("/goods").asLong()).isEqualTo(28_500);
    assertThat(o.at("/delivery").asLong()).isEqualTo(900);   // Mira's parcel reaches 150 dollars, Tomas's does not
    assertThat(o.at("/total").asLong()).isEqualTo(28_500 + 900 + 1_320 + 960);
    assertThat(o.at("/can").valueStream().map(JsonNode::asString)).containsExactly("cancel");
    assertThat(o.at("/parcels/0/can").size()).isZero();
    assertThat(o.at("/parcels/0").has("fee")).isFalse();
    settled();
    assertThat(gallery.holds.get(p.id()).state).isEqualTo("kept");
    assertThat(gallery.stock("ferry")).isZero();
    assertThat(gallery.stock("owl")).isZero();
    assertThat(gallery.stock("tide")).isEqualTo(9);
  }

  @Test
  void theSameCheckoutSentManyTimesAtOnceMakesOneOrder() {
    gallery.afterHold = () -> sleep(150);
    Map<String, Object> request = checkout("approve", "tide", 1, "owl", 1);
    List<Reply> replies = atOnce(12, () -> post("/api/orders", request));
    assertThat(replies).allMatch(r -> r.status() == 201);
    assertThat(replies.stream().map(r -> r.at("/order/id").asString() + r.at("/access").asString()).distinct()).hasSize(1);
    assertThat(db.sql("select count(*) from orders").query(Integer.class).single()).isEqualTo(1);
    assertThat(gallery.stock("tide")).isEqualTo(9);

    Reply later = post("/api/orders", request);
    assertThat(later.at("/order/id")).isEqualTo(replies.getFirst().at("/order/id"));
    request.put("lines", lines("tide", 2));
    assertThat(post("/api/orders", request).code()).isEqualTo("key_used");
  }

  @Test
  void theLastPieceIsSoldOnce() {
    long total = total(lines("ferry", 1));
    List<Reply> replies = atOnce(10, () -> post("/api/orders", checkoutFor(total, "approve", "ferry", 1)));
    assertThat(replies.stream().filter(r -> r.status() == 201)).hasSize(1);
    assertThat(replies.stream().filter(r -> r.status() == 409)).hasSize(9)
        .allMatch(r -> r.code().equals("changed") && r.at("/quote/problems/0/code").asString().equals("sold_out"));
    settled();
    assertThat(gallery.stock("ferry")).isZero();
  }

  @Test
  void aNewPriceOrLessStockGivesTheNewQuoteAndTakesNothing() {
    Map<String, Object> request = checkout("approve", "tide", 2);
    gallery.choices.get("tide").price = 5_000;
    Reply r = post("/api/orders", request);
    assertThat(r.status()).isEqualTo(409);
    assertThat(r.code()).isEqualTo("changed");
    assertThat(r.at("/quote/total").asLong()).isEqualTo(10_000 + 900 + 800);
    settled();
    assertThat(gallery.stock("tide")).isEqualTo(10);

    // The buyer agrees to the new price. The key was never used up, so the same page can go on with it.
    request.put("total", r.at("/quote/total").asLong());
    gallery.choices.get("tide").stock = 1;
    r = post("/api/orders", request);
    assertThat(r.code()).isEqualTo("changed");
    assertThat(r.at("/quote/problems/0/most").asInt()).isEqualTo(1);
    assertThat(r.at("/quote/problems/0/message").asString()).isEqualTo("Only 1 of Low tide is left.");
    assertThat(gallery.stock("tide")).isEqualTo(1);
    gallery.choices.get("tide").stock = 2;
    assertThat(post("/api/orders", request).status()).isEqualTo(201);
  }

  @Test
  void limitsOnOneOrderAreCheckedBeforeAnythingIsHeld() {
    Reply r = post("/api/orders", checkoutFor(1, "approve", "tide", 6));
    assertThat(r.code()).isEqualTo("changed");
    assertThat(r.at("/quote/problems/0/message").asString()).isEqualTo("You can order up to 5 of Low tide.");
    assertThat(gallery.calls).doesNotContain("hold");
  }

  @Test
  void aDeclinedPaymentLeavesNothingBehind() {
    Map<String, Object> request = checkout("decline", "ferry", 1);
    Reply r = post("/api/orders", request);
    assertThat(r.status()).isEqualTo(402);
    assertThat(r.code()).isEqualTo("declined");
    settled();
    assertThat(gallery.stock("ferry")).isEqualTo(1);
    assertThat(db.sql("select count(*) from orders").query(Integer.class).single()).isZero();
    request.put("pay", "approve");
    assertThat(post("/api/orders", request).status()).isEqualTo(201);
  }

  @Test
  void aPaymentThatAsksWaitsForTheBuyer() {
    Placed yes = place("ask", "tide", 1), no = place("ask", "owl", 1);
    assertThat(order(yes).at("/needsConfirm").asBoolean()).isTrue();
    assertThat(order(yes).at("/can").valueStream().map(JsonNode::asString)).containsExactly("confirm", "cancel");
    assertThat(post("/api/orders/" + yes.id() + "/confirm", Map.of("accept", true), yes.key()).at("/order/state").asString()).isEqualTo("paid");
    assertThat(post("/api/orders/" + yes.id() + "/confirm", Map.of("accept", true), yes.key()).status()).isEqualTo(200);
    assertThat(post("/api/orders/" + yes.id() + "/confirm", Map.of("accept", false), yes.key()).code()).isEqualTo("wrong_step");
    assertThat(post("/api/orders/" + no.id() + "/confirm", Map.of("accept", false), no.key()).at("/order/state").asString()).isEqualTo("cancelled");
    settled();
    assertThat(gallery.stock("owl")).isEqualTo(2);
    assertThat(gallery.stock("tide")).isEqualTo(9);
  }

  @Test
  void anUnpaidOrderExpiresAndGivesItsStockBack() {
    Placed p = place("ask", "ferry", 1), q = place("ask", "owl", 1);
    clock.add(Duration.ofMinutes(29));
    jobs.expire();
    assertThat(order(p).at("/state").asString()).isEqualTo("waiting");
    clock.add(Duration.ofMinutes(2));
    // Even before the job has run, it is too late to pay.
    assertThat(post("/api/orders/" + p.id() + "/confirm", Map.of("accept", true), p.key()).code()).isEqualTo("wrong_step");
    jobs.expire();
    for (Placed x : List.of(p, q)) {
      assertThat(order(x).at("/state").asString()).isEqualTo("cancelled");
      assertThat(order(x).at("/refunded").asLong()).isZero();
    }
    settled();
    assertThat(gallery.stock("ferry")).isEqualTo(1);
    assertThat(gallery.stock("owl")).isEqualTo(2);
  }

  @Test
  void anApprovalThatComesAfterTheOrderExpiredIsPaidBack() {
    Placed p = place("ask", "ferry", 1);
    // The buyer says yes in time, and the provider approves. Before its answer is written down, the order expires.
    payments.afterConfirm = () -> { clock.add(Duration.ofMinutes(31)); jobs.expire(); };
    Reply r = post("/api/orders/" + p.id() + "/confirm", Map.of("accept", true), p.key());
    assertThat(r.at("/order/state").asString()).isEqualTo("cancelled");
    assertThat(r.at("/order/refunded")).isEqualTo(r.at("/order/total"));
    settled();
    assertThat(db.sql("select sum(amount) from practice_refunds").query(Long.class).single()).isEqualTo(r.at("/order/total").asLong());
    assertThat(gallery.stock("ferry")).isEqualTo(1);
  }

  @Test
  void aProviderThatGivesNoAnswerIsAskedAgainByTheSameCheckout() {
    Map<String, Object> request = checkout("approve", "ferry", 1);
    payments.beforeStart = () -> { payments.beforeStart = () -> {}; throw new IllegalStateException("no answer"); };
    assertThat(post("/api/orders", request).status()).isEqualTo(500);
    Reply again = post("/api/orders", request);
    assertThat(again.status()).isEqualTo(201);
    assertThat(again.at("/order/state").asString()).isEqualTo("paid");
    assertThat(db.sql("select count(*) from orders").query(Integer.class).single()).isEqualTo(1);
  }

  @Test
  void aCheckoutWhoseServerStoppedHalfWayIsCleanedUp() {
    // Held at the gallery, but the server stopped before there was an order.
    Map<String, Object> request = checkout("approve", "ferry", 1);
    assertThat(desk.claim((String) request.get("key"), "AAAAA-AAAAA", "x")).isTrue();
    galleryClient.hold("AAAAA-AAAAA", List.of(new Shapes.BasketLine("ferry", 1)));
    assertThat(gallery.stock("ferry")).isZero();
    clock.add(Duration.ofSeconds(61));
    jobs.expire();
    settled();
    assertThat(db.sql("select count(*) from checkouts").query(Integer.class).single()).isZero();
    assertThat(gallery.holds.get("AAAAA-AAAAA").state).isEqualTo("released");
    assertThat(post("/api/orders", request).status()).isEqualTo(201);
  }

  @Test
  void aSlowCheckoutThatWasGivenUpMeanwhileSavesNothing() {
    Map<String, Object> request = checkout("approve", "ferry", 1);
    gallery.afterHold = () -> { gallery.afterHold = () -> {}; clock.add(Duration.ofSeconds(61)); jobs.expire(); };
    Reply r = post("/api/orders", request);
    assertThat(r.status()).isEqualTo(503);
    assertThat(r.code()).isEqualTo("too_slow");
    settled();
    assertThat(gallery.stock("ferry")).isEqualTo(1);
    assertThat(db.sql("select count(*) from orders").query(Integer.class).single()).isZero();
  }

  @Test
  void whatIsMissingIsSaidByField() {
    Map<String, Object> request = checkoutFor(1, "approve", "tide", 1);
    request.put("customer", Map.of("name", " ", "email", "no", "address", Map.of("country", "XX")));
    Reply r = post("/api/orders", request);
    assertThat(r.status()).isEqualTo(422);
    assertThat(r.at("/fields").propertyNames()).containsExactlyInAnyOrder("name", "email", "street", "city", "postcode", "country");
    for (Object bad : List.of(Map.of(), "[]", "{", Map.of("key", "short"))) assertThat(post("/api/orders", bad).status()).isEqualTo(422);
    for (Object qty : List.of(0, -1, 1.5, "2", 100_000)) assertThat(post("/api/quote", Map.of("lines", lines("tide", qty))).status()).isEqualTo(422);
    assertThat(gallery.calls).doesNotContain("hold");
  }

  @Test
  void anAddressThatIsNotNeededIsNotKept() {
    Map<String, Object> request = checkoutFor(4_860, "approve", "tide", 1);
    request.put("delivery", "collect");
    Reply r = post("/api/orders", request);
    assertThat(r.status()).isEqualTo(201);
    assertThat(r.at("/order/customer/address").isNull()).isTrue();
    assertThat(db.sql("select count(*) from orders where street is null and city is null").query(Integer.class).single()).isEqualTo(1);
  }

  @Test
  void aQuoteListsEveryProblemAndNeverFails() {
    gallery.choices.get("ferry").stock = 0;
    gallery.choices.get("owl").live = false;
    Reply r = post("/api/quote", Map.of("lines", lines("ferry", 1, "owl", 1, "tide", 11, "tide", 1), "delivery", "nonsense"));
    assertThat(r.status()).isEqualTo(200);
    assertThat(r.at("/problems").valueStream().map(p -> p.at("/sku").asString() + " " + p.at("/code").asString() + " " + p.at("/most").asInt()))
        .containsExactly("ferry sold_out 0", "owl gone 0", "tide fewer 5");
    assertThat(r.at("/count").asInt()).isEqualTo(13);
    assertThat(post("/api/quote", Map.of("lines", List.of())).at("/total").asLong()).isZero();
  }

  /** Random baskets through the whole service: what is stored is what was quoted, and the parcels add up to the order. */
  @Test
  void storedOrdersAlwaysAddUp() {
    Random random = new Random(11);
    for (int i = 0; i < 12; i++) gallery.sell("r" + i, "R" + i, List.of("mira", "tomas", "ines").get(i % 3), 1 + random.nextInt(30_000), 1_000);
    for (int round = 0; round < 25; round++) {
      Map<String, Object> basket = new LinkedHashMap<>();
      for (int i = 0, n = 1 + random.nextInt(6); i < n; i++) basket.put("r" + random.nextInt(12), 1 + random.nextInt(5));
      List<Object> flat = new ArrayList<>();
      basket.forEach((k, v) -> { flat.add(k); flat.add(v); });
      JsonNode quote = post("/api/quote", Map.of("lines", lines(flat.toArray()), "delivery", "post")).body(), o = order(place("approve", flat.toArray()));
      for (String sum : List.of("goods", "delivery", "tax", "total")) {
        assertThat(o.at("/" + sum).asLong()).isEqualTo(quote.at("/" + sum).asLong())
            .isEqualTo(o.at("/parcels").valueStream().mapToLong(p -> p.at("/" + sum).asLong()).sum());
      }
    }
  }

  private static void sleep(long ms) {
    try { Thread.sleep(ms); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
  }
}
