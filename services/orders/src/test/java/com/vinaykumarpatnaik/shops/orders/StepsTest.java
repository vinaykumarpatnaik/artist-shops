package com.vinaykumarpatnaik.shops.orders;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class StepsTest extends Running {
  private JsonNode parcel(String email, String id) { return get("/api/studio/parcels/" + id, as(email)).at("/parcel"); }

  private Reply refund(String email, String id, Object amount, int version) {
    return post("/api/studio/parcels/" + id + "/refund", Map.of("amount", amount, "version", version), as(email));
  }

  @Test
  void aParcelGoesFromNewToDelivered() {
    String id = place("approve", "ferry", 1).id() + "-1";
    assertThat(parcel(MIRA, id).at("/can").valueStream().map(JsonNode::asString)).containsExactly("cancel", "pack");
    assertThat(step(MIRA, id, "send", 2).code()).isEqualTo("wrong_step");
    assertThat(step(MIRA, id, "pack", 2).at("/parcel/state").asString()).isEqualTo("packed");
    JsonNode sent = post("/api/studio/parcels/" + id + "/step", Map.of("step", "send", "version", 3, "tracking", " TR 1 "), as(MIRA)).at("/parcel");
    assertThat(sent.at("/tracking").asString()).isEqualTo("TR 1");
    JsonNode done = step(MIRA, id, "deliver", 4).at("/parcel");
    assertThat(done.at("/events").valueStream().map(e -> e.at("/what").asString())).containsExactly("Ordered", "Paid", "Packed", "Sent", "Delivered");
    assertThat(done.at("/fee").asLong()).isEqualTo(960);
    assertThat(done.at("/earns").asLong()).isEqualTo(12_000 + 900 - 960);
    for (String s : List.of("cancel", "pack", "send", "deliver")) assertThat(step(MIRA, id, s, 5).code()).isEqualTo("wrong_step");
    assertThat(post("/api/studio/parcels/" + id + "/step", Map.of("step", "fly", "version", 5), as(MIRA)).status()).isEqualTo(422);
  }

  @Test
  void ofTwoStepsAtOnceOneWins() {
    for (int round = 0; round < 5; round++) {
      String id = place("approve", "tide", 1).id() + "-1";
      List<Reply> replies = atOnce(6, () -> step(MIRA, id, "pack", 2));
      assertThat(replies.stream().filter(r -> r.status() == 200)).hasSize(1);
      assertThat(replies.stream().filter(r -> r.status() == 409 && r.code().equals("changed"))).hasSize(5);
      assertThat(parcel(MIRA, id).at("/version").asInt()).isEqualTo(3);
    }
  }

  @Test
  void theBuyerCancelsOrTheArtistPacksButNeverBoth() {
    for (int round = 0; round < 8; round++) {
      Placed p = place("approve", "tide", 1);
      boolean[] turn = {false};
      List<Integer> codes = atOnce(2, () -> {
        boolean buyer;
        synchronized (turn) { buyer = turn[0]; turn[0] = true; }
        return buyer ? post("/api/orders/" + p.id() + "/cancel", Map.of(), p.key()).status() : step(MIRA, p.id() + "-1", "pack", 2).status();
      });
      assertThat(codes).containsExactlyInAnyOrder(200, 409);
    }
  }

  @Test
  void refundsNeverExceedWhatIsLeft() {
    String id = place("approve", "ferry", 1).id() + "-1";   // 120 dollars, 9 delivery, 9.60 tax
    long total = 13_860;
    List<Reply> replies = atOnce(8, () -> refund(MIRA, id, 10_000, 2));
    assertThat(replies.stream().filter(r -> r.status() == 200)).hasSize(1);
    assertThat(parcel(MIRA, id).at("/refunded").asLong()).isEqualTo(10_000);
    Reply tooMuch = refund(MIRA, id, total - 10_000 + 1, 3);
    assertThat(tooMuch.status()).isEqualTo(422);
    assertThat(tooMuch.at("/fields/amount").asString()).isEqualTo("Enter an amount above zero, up to $38.60.");
    assertThat(refund(MIRA, id, 0, 3).status()).isEqualTo(422);
    assertThat(refund(MIRA, id, -5, 3).status()).isEqualTo(422);
    Reply rest = post("/api/office/parcels/" + id + "/refund", Map.of("amount", total - 10_000, "version", 3), as(OWNER));
    assertThat(rest.at("/parcel/refunded").asLong()).isEqualTo(total);
    assertThat(rest.at("/parcel/earns").asLong()).isZero();
    assertThat(rest.at("/parcel/events").valueStream().map(e -> e.at("/note").asString())).contains("$100 given back by the artist.", "$38.60 given back by the gallery.");
    assertThat(refund(MIRA, id, 1, 4).code()).isEqualTo("wrong_step");
    settled();
    assertThat(db.sql("select sum(amount) from practice_refunds").query(Long.class).single()).isEqualTo(total);
  }

  @Test
  void aReturnGivesBackWhatIsLeftAndThePiecesOnlyWhenTheyAreFine() {
    Placed p = place("approve", "tide", 2, "owl", 1);
    settled();
    take(MIRA, p.id() + "-1", "pack", "send", "deliver");
    take(TOMAS, p.id() + "-2", "pack", "send");
    refund(MIRA, p.id() + "-1", 500, 5);
    assertThat(step(MIRA, p.id() + "-1", "return", 6).at("/parcel/state").asString()).isEqualTo("returned");
    assertThat(post("/api/studio/parcels/" + p.id() + "-2/step", Map.of("step", "return", "version", 4, "restock", false), as(TOMAS)).status()).isEqualTo(200);
    settled();
    assertThat(gallery.stock("tide")).isEqualTo(10);
    assertThat(gallery.stock("owl")).isEqualTo(1);
    assertThat(order(p).at("/refunded")).isEqualTo(order(p).at("/total"));
    assertThat(order(p).at("/state").asString()).isEqualTo("paid");
  }

  @Test
  void anArtistCancelsOnlyTheirOwnPart() {
    Placed p = place("approve", "ferry", 1, "owl", 1);
    settled();
    take(TOMAS, p.id() + "-2", "pack", "cancel");
    settled();
    assertThat(gallery.stock("owl")).isEqualTo(2);
    assertThat(gallery.stock("ferry")).isZero();
    assertThat(order(p).at("/parcels/0/state").asString()).isEqualTo("new");
    assertThat(order(p).at("/state").asString()).isEqualTo("paid");
    // The buyer can still call the rest off.
    assertThat(post("/api/orders/" + p.id() + "/cancel", Map.of(), p.key()).at("/order/state").asString()).isEqualTo("cancelled");
    settled();
    assertThat(gallery.stock("ferry")).isEqualTo(1);
    assertThat(gallery.stock("owl")).isEqualTo(2);
  }

  @Test
  void aPartCancelledBeforeThePaymentIsPaidBackWhenThePaymentComes() {
    Placed p = place("ask", "ferry", 1, "owl", 1);
    take(TOMAS, p.id() + "-2", "cancel");
    settled();
    assertThat(gallery.stock("owl")).isEqualTo(2);
    JsonNode o = post("/api/orders/" + p.id() + "/confirm", Map.of("accept", true), p.key()).at("/order");
    assertThat(o.at("/state").asString()).isEqualTo("paid");
    assertThat(o.at("/refunded")).isEqualTo(o.at("/parcels/1/total"));
    settled();
    assertThat(gallery.holds.get(p.id()).state).isEqualTo("kept");
    assertThat(gallery.stock("ferry")).isZero();
  }

  @Test
  void aCancelledOrderCanNoLongerBePaid() {
    Placed p = place("ask", "ferry", 1);
    assertThat(post("/api/orders/" + p.id() + "/cancel", Map.of(), p.key()).at("/order/state").asString()).isEqualTo("cancelled");
    assertThat(post("/api/orders/" + p.id() + "/cancel", Map.of(), p.key()).code()).isEqualTo("wrong_step");
    assertThat(post("/api/orders/" + p.id() + "/confirm", Map.of("accept", true), p.key()).code()).isEqualTo("wrong_step");
    settled();
    assertThat(db.sql("select state from practice_payments").query(String.class).single()).isEqualTo("declined");
  }

  @Test
  void theBuyerCannotCancelWhatIsAlreadyPacked() {
    Placed p = place("approve", "ferry", 1, "owl", 1);
    take(TOMAS, p.id() + "-2", "pack");
    assertThat(order(p).at("/can").size()).isZero();
    assertThat(post("/api/orders/" + p.id() + "/cancel", Map.of(), p.key()).code()).isEqualTo("wrong_step");
  }

  @Test
  void figuresCountDaysInTheGallerysTimeZone() {
    clock.now = Instant.parse("2026-06-15T06:30:00Z");                 // still the 14th in Los Angeles
    Placed first = place("approve", "tide", 1);
    clock.add(Duration.ofHours(1));                                               // now the 15th
    Placed second = place("approve", "tide", 2, "owl", 1);
    Placed gone = place("approve", "ferry", 1);
    post("/api/orders/" + gone.id() + "/cancel", Map.of(), gone.key());
    place("ask", "tide", 1);
    refund(MIRA, second.id() + "-1", 1_000, 2);

    long one = 4_500 + 900 + 360, two = 9_000 + 900 + 720 - 1_000, owl = 6_000 + 900 + 480;
    JsonNode office = get("/api/office/sales", as(OWNER)).body();
    assertThat(office.at("/days").size()).isEqualTo(30);
    assertThat(office.at("/days/28").toString()).isEqualTo("{\"day\":\"2026-06-14\",\"orders\":1,\"total\":" + one + "}");
    assertThat(office.at("/days/29").toString()).isEqualTo("{\"day\":\"2026-06-15\",\"orders\":1,\"total\":" + (two + owl) + "}");
    assertThat(office.at("/today").asLong()).isEqualTo(two + owl);
    assertThat(office.at("/sold30").asLong()).isEqualTo(one + two + owl);
    assertThat(office.at("/fees30").asLong()).isEqualTo(360 + 720 + 480);
    assertThat(office.at("/orders30").asInt()).isEqualTo(2);
    assertThat(office.at("/toSend").asInt()).isEqualTo(3);
    assertThat(office.at("/late").size()).isZero();

    JsonNode mira = get("/api/studio/sales", as(MIRA)).body();
    assertThat(mira.at("/earned30").asLong()).isEqualTo(4_500 + 900 - 360 + 9_000 + 900 - 720 - 1_000);
    assertThat(mira.at("/orders30").asInt()).isEqualTo(2);
    assertThat(mira.at("/toSend").asInt()).isEqualTo(2);
    assertThat(get("/api/studio/sales", as(TOMAS)).at("/orders30").asInt()).isEqualTo(1);

    clock.add(Duration.ofDays(3).minusMinutes(59));                              // three days and a minute after the first order
    office = get("/api/office/sales", as(OWNER)).body();
    assertThat(office.at("/late").valueStream().map(p -> p.at("/id").asString())).containsExactly(first.id() + "-1");
    assertThat(office.toString()).doesNotContain(EMAIL);
  }
}
