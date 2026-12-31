package com.vinaykumarpatnaik.shops.gallery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import com.vinaykumarpatnaik.shops.common.Problem;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

class HoldsTest extends GalleryTest {
  private static final String PRINT = "quiet-harbor-print";
  private static final String ORIGINAL = "quiet-harbor-original";
  private static final String KITE = "red-kite-original";
  private static final Duration LATE = Duration.ofMinutes(46);

  private static Holds.Wanted want(String sku, int qty) { return new Holds.Wanted(sku, qty); }

  @Test
  void takesStockAndAnswersTheSameAgain() {
    Holds.Answer first = holds.take("ORDER-1", List.of(want(PRINT, 2), want(KITE, 1)));
    assertThat(first.problems()).isEmpty();
    assertThat(first.lines()).containsExactly(
        new Holds.Line(PRINT, 2, "quiet-harbor", "quiet harbor", "Original", "art/quiet-harbor.svg", "ana-reed", "Ana Reed", 3000, 8),
        new Holds.Line(KITE, 1, "red-kite", "red kite", "Original", "art/red-kite.svg", "ben-holt", "Ben Holt", 9000, 4));
    // The same request again, even in another order, takes nothing more.
    assertThat(holds.take("ORDER-1", List.of(want(KITE, 1), want(PRINT, 2)))).isEqualTo(first);
    assertThat(stock(PRINT)).isEqualTo(8);
    assertThatThrownBy(() -> holds.take("ORDER-1", List.of(want(PRINT, 3)))).isInstanceOf(Problem.class).extracting("code").isEqualTo("key_used");
    assertThat(stock(PRINT)).isEqualTo(8);
  }

  @Test
  void takesAllOrNothing() {
    choice("quiet-harbor", "gone-already", 0, 100);
    choice("quiet-harbor", "nearly-gone", 1, 100);
    work("cy-lund", "closed-shop", "live", "{}", "{}", "{}", 1);
    choice("closed-shop", "closed-shop-1", 1, 100);
    work("ana-reed", "not-yet", "draft", "{}", "{}", "{}", 1);
    choice("not-yet", "not-yet-1", 1, 100);
    Holds.Answer answer = holds.take("ORDER-1", List.of(want(PRINT, 2), want("gone-already", 1), want("nearly-gone", 2), want("closed-shop-1", 1), want("not-yet-1", 1), want("never was!", 1)));
    assertThat(answer.problems()).extracting(Holds.QuoteProblem::sku, Holds.QuoteProblem::code, Holds.QuoteProblem::most).containsExactlyInAnyOrder(
        org.assertj.core.groups.Tuple.tuple("gone-already", "sold_out", 0), org.assertj.core.groups.Tuple.tuple("nearly-gone", "fewer", 1),
        org.assertj.core.groups.Tuple.tuple("closed-shop-1", "gone", 0), org.assertj.core.groups.Tuple.tuple("not-yet-1", "gone", 0), org.assertj.core.groups.Tuple.tuple("never was!", "gone", 0));
    assertThat(stock(PRINT)).isEqualTo(10);
    assertThat(stock("nearly-gone")).isEqualTo(1);
    assertThatThrownBy(() -> holds.keep("ORDER-1")).extracting("code").isEqualTo("expired");
  }

  @Test
  void theDatabaseItselfRefusesStockBelowZero() {
    assertThatThrownBy(() -> db.sql("UPDATE choices SET stock = stock - 2 WHERE sku = :s").param("s", ORIGINAL).update()).isInstanceOf(DataIntegrityViolationException.class);
  }

  @Test
  void manyBuyersNeverGetMoreThanThereIs() throws Exception {
    List<Callable<Holds.Answer>> buyers = new ArrayList<>();
    for (int i = 0; i < 60; i++) {
      int n = i;
      // Half ask in the other order, which would deadlock if the locks followed the request.
      List<Holds.Wanted> lines = n % 2 == 0 ? List.of(want(PRINT, 1), want(KITE, 1)) : List.of(want(KITE, 1), want(PRINT, 1));
      buyers.add(() -> holds.take("BUYER-" + n, lines));
    }
    List<Holds.Answer> answers = together(buyers);
    assertThat(answers.stream().filter(a -> a.problems().isEmpty())).hasSize(5);
    assertThat(stock(KITE)).isZero();
    assertThat(stock(PRINT)).isEqualTo(5);
    assertThat(answers.stream().filter(a -> !a.problems().isEmpty())).allSatisfy(a -> assertThat(a.problems()).extracting(Holds.QuoteProblem::code).containsExactly("sold_out"));
  }

  @Test
  void theSameRequestManyTimesAtOnceTakesStockOnce() throws Exception {
    List<Callable<Holds.Answer>> tries = new ArrayList<>();
    for (int i = 0; i < 20; i++) tries.add(() -> holds.take("ORDER-1", List.of(want(PRINT, 3))));
    assertThat(together(tries).stream().distinct()).hasSize(1);
    assertThat(stock(PRINT)).isEqualTo(7);
  }

  @Test
  void aLatePaymentAndTheClockCannotBothWin() throws Exception {
    db.sql("UPDATE choices SET stock = 40 WHERE sku = :s").param("s", PRINT).update();
    for (int i = 0; i < 40; i++) holds.take("ORDER-" + i, List.of(want(PRINT, 1)));
    assertThat(stock(PRINT)).isZero();
    clock.ahead(LATE);
    List<Callable<Boolean>> race = new ArrayList<>();
    for (int i = 0; i < 40; i++) {
      int n = i;
      race.add(() -> {
        try {
          holds.keep("ORDER-" + n);
          return true;
        } catch (Problem p) {
          assertThat(p.code()).isEqualTo("expired");
          return false;
        }
      });
    }
    // Several instances run the same job at once.
    for (int i = 0; i < 3; i++) race.add(() -> { holds.expire(); return false; });
    long kept = together(race).stream().filter(k -> k).count();
    holds.expire();
    assertThat(stock(PRINT)).isEqualTo((int) (40 - kept));
    assertThat(db.sql("SELECT count(*) FROM holds WHERE state = 'kept'").query(Long.class).single()).isEqualTo(kept);
    assertThat(db.sql("SELECT count(*) FROM holds WHERE state = 'held'").query(Long.class).single()).isZero();
  }

  @Test
  void stockAddsUpWhateverHappensAtOnce() throws Exception {
    db.sql("UPDATE choices SET stock = 200 WHERE sku IN (:s)").param("s", List.of(PRINT, KITE)).update();
    List<Callable<Boolean>> all = new ArrayList<>();
    for (int i = 0; i < 30; i++) {
      String id = "ORDER-" + i;
      all.add(() -> {
        try {
          return holds.take(id, List.of(want(KITE, 2), want(PRINT, 1))).problems().isEmpty();
        } catch (Problem releasedFirst) {
          return releasedFirst.code().equals("expired");
        }
      });
      all.add(() -> { holds.release(id, List.of(PRINT)); return true; });
      all.add(() -> { holds.release(id, null); return true; });
      all.add(() -> { holds.release(id, null); return true; });
      all.add(() -> post(ANA, "/api/studio/stock", Map.of("sku", PRINT, "change", 1)).status() == 200);
    }
    assertThat(together(all)).containsOnly(true);
    // Every hold was released, before or after it arrived, so only the artist's 30 are extra.
    assertThat(stock(KITE)).isEqualTo(200);
    assertThat(stock(PRINT)).isEqualTo(230);
  }

  @Test
  void unpaidHoldsEndAfter45Minutes() {
    holds.take("ORDER-1", List.of(want(ORIGINAL, 1)));
    holds.take("ORDER-2", List.of(want(PRINT, 1)));
    holds.keep("ORDER-2");
    clock.ahead(Duration.ofMinutes(44));
    holds.expire();
    assertThat(stock(ORIGINAL)).isZero();
    clock.ahead(LATE);
    holds.expire();
    holds.expire();
    assertThat(stock(ORIGINAL)).isEqualTo(1);
    assertThat(stock(PRINT)).isEqualTo(9);
    assertThatThrownBy(() -> holds.keep("ORDER-1")).extracting("code").isEqualTo("expired");
    holds.keep("ORDER-2");
  }

  @Test
  void aReturnGivesEachLineBackOnce() {
    holds.take("ORDER-1", List.of(want(PRINT, 3), want(KITE, 2)));
    holds.keep("ORDER-1");
    holds.release("ORDER-1", List.of(PRINT, "someone-elses"));
    holds.release("ORDER-1", List.of(PRINT));
    assertThat(stock(PRINT)).isEqualTo(10);
    assertThat(stock(KITE)).isEqualTo(3);
    holds.release("ORDER-1", null);
    holds.release("ORDER-1", null);
    assertThat(stock(PRINT)).isEqualTo(10);
    assertThat(stock(KITE)).isEqualTo(5);
    // The message that it was paid may be delivered twice.
    holds.keep("ORDER-1");
    assertThat(stock(KITE)).isEqualTo(5);
  }

  @Test
  void aHoldThatArrivesAfterItsReleaseTakesNothing() {
    holds.release("ORDER-1", null);
    assertThatThrownBy(() -> holds.take("ORDER-1", List.of(want(PRINT, 1)))).extracting("code").isEqualTo("expired");
    assertThat(stock(PRINT)).isEqualTo(10);
  }

  @Test
  void overHttp() {
    Reply hold = post("/internal/holds", Map.of("id", "7KQ2M-X9D4T", "lines", List.of(Map.of("sku", PRINT, "qty", 2), Map.of("sku", KITE, "qty", 1))));
    assertThat(hold.status()).isEqualTo(200);
    assertThat(hold.body().at("/lines/0").propertyNames()).containsExactlyInAnyOrder("sku", "qty", "workId", "title", "label", "image", "artistId", "artistName", "price", "stock");
    assertThat(post("/internal/holds/7KQ2M-X9D4T/keep", Map.of()).status()).isEqualTo(200);
    assertThat(post("/internal/holds/7KQ2M-X9D4T/release", Map.of("lines", List.of(Map.of("sku", PRINT, "qty", 2)))).status()).isEqualTo(200);
    assertThat(stock(PRINT)).isEqualTo(10);
    assertThat(post("/internal/holds/7KQ2M-X9D4T/release", null).status()).isEqualTo(200);
    assertThat(stock(KITE)).isEqualTo(5);
    assertThat(post("/internal/holds/UNKNOWN-1/keep", Map.of()).code()).isEqualTo("expired");

    for (Object bad : List.of(Map.of("id", "x y z 1", "lines", List.of(Map.of("sku", PRINT, "qty", 1))), Map.of("id", "ORDER-9", "lines", List.of()), Map.of("id", "ORDER-9"),
        Map.of("id", "ORDER-9", "lines", List.of(Map.of("sku", PRINT, "qty", 0))), Map.of("id", "ORDER-9", "lines", List.of(Map.of("sku", PRINT, "qty", 6))),
        Map.of("id", "ORDER-9", "lines", List.of(Map.of("sku", PRINT, "qty", 3), Map.of("sku", PRINT, "qty", 3))), "{\"id\":\"ORDER-9\",\"lines\":[null]}",
        "{\"id\":\"ORDER-9\",\"lines\":[{\"sku\":\"quiet-harbor-print\",\"qty\":1.5}]}", "{\"id\":\"ORDER-9\",\"lines\":[{\"sku\":\"a\\u0000b\",\"qty\":1}]}", "not json")) {
      assertThat(post("/internal/holds", bad).status()).as("%s", bad).isEqualTo(422);
    }
    assertThat(stock(PRINT)).isEqualTo(10);
  }

  @Test
  void pricesTakeNothingAndSkipWhatIsNotForSale() {
    Reply prices = post("/internal/prices", Map.of("skus", List.of(KITE, "nope", PRINT)));
    assertThat(prices.body().path("lines").valueStream().map(l -> l.path("sku").asString())).containsExactly(KITE, PRINT);
    assertThat(prices.body().at("/lines/1/price").asLong()).isEqualTo(3000);
    assertThat(stock(PRINT)).isEqualTo(10);
    assertThat(post("/internal/prices", Map.of("skus", List.of())).body().path("lines").size()).isZero();
    assertThat(post("/internal/prices", Map.of()).status()).isEqualTo(422);
  }
}
