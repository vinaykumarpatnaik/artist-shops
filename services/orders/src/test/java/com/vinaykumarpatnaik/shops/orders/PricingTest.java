package com.vinaykumarpatnaik.shops.orders;

import static org.assertj.core.api.Assertions.assertThat;

import com.vinaykumarpatnaik.shops.orders.Shapes.BasketLine;
import com.vinaykumarpatnaik.shops.orders.Shapes.DeliveryWay;
import com.vinaykumarpatnaik.shops.orders.Shapes.Line;
import com.vinaykumarpatnaik.shops.orders.Shapes.Quote;
import com.vinaykumarpatnaik.shops.orders.Shapes.QuoteParcel;
import com.vinaykumarpatnaik.shops.orders.Shapes.Settings;
import java.math.BigInteger;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.stream.Stream;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class PricingTest {
  private static final Path CASES = Path.of("../../contract/pricing-cases.json");

  private static Settings settings(int taxRate, int maxLines, int maxEach) {
    return new Settings("", true, "USD", "en-US", "UTC", List.of("US"), List.of(), "", taxRate, maxLines, maxEach);
  }

  /** The examples the browser demo has to meet as well. */
  @TestFactory
  Stream<DynamicTest> meetsEveryWorkedExample() throws Exception {
    JsonNode file = JsonMapper.builder().build().readTree(Files.readString(CASES));
    assertThat(file.get("cases").size()).isGreaterThanOrEqualTo(25);
    return file.get("cases").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(), () -> check(file, c)));
  }

  private static void check(JsonNode file, JsonNode c) {
    List<BasketLine> basket = new ArrayList<>();
    Map<String, Pricing.Item> items = new HashMap<>();
    for (JsonNode l : c.get("lines")) {
      String sku = l.get("sku").asString();
      basket.add(new BasketLine(sku, l.get("qty").asInt()));
      if (l.path("gone").asBoolean(false)) continue;
      String artist = l.get("artist").asString();
      items.put(sku, new Pricing.Item(sku, "w", l.get("title").asString(), "", "", artist, artist, l.get("price").asLong(), l.get("stock").asInt()));
    }
    JsonNode d = c.get("delivery");
    DeliveryWay way = d.isNull() ? null
        : new DeliveryWay(d.get("id").asString(), "", "", d.get("price").asLong(), d.get("freeFrom").isNull() ? null : d.get("freeFrom").asLong(), true);
    Settings settings = settings(c.get("taxRate").asInt(), c.path("maxLines").asInt(file.get("maxLines").asInt()), c.path("maxEach").asInt(file.get("maxEach").asInt()));

    Quote q = Pricing.quote(basket, items, way, settings);

    JsonNode want = c.get("quote");
    assertThat(List.<Number>of((long) q.count(), q.goods(), q.delivery(), q.tax(), q.total()))
        .isEqualTo(Stream.of("count", "goods", "delivery", "tax", "total").map(k -> want.get(k).asLong()).toList());
    assertThat(q.parcels().stream().map(p -> p.artistId() + p.lines().stream().map(Line::sku).toList() + p.goods() + "/" + p.delivery() + "/" + p.tax() + "/" + p.total() + "/" + p.toFree()).toList())
        .isEqualTo(want.get("parcels").valueStream().map(p -> p.get("artist").asString() + p.get("skus").valueStream().map(JsonNode::asString).toList()
            + p.get("goods").asLong() + "/" + p.get("delivery").asLong() + "/" + p.get("tax").asLong() + "/" + p.get("total").asLong() + "/"
            + (p.get("toFree").isNull() ? null : p.get("toFree").asLong())).toList());
    assertThat(q.problems().stream().map(p -> p.sku() + " " + p.code().word() + " " + p.most() + " " + p.message()).toList())
        .isEqualTo(want.get("problems").valueStream()
            .map(p -> p.get("sku").asString() + " " + p.get("code").asString() + " " + p.get("most").asInt() + " " + p.get("message").asString()).toList());
  }

  /** Whatever is in the basket, nothing is lost or made up between lines, parcels and the order. */
  @Test
  void sumsAlwaysAddUp() {
    Random random = new Random(7);
    for (int round = 0; round < 20_000; round++) {
      int taxRate = random.nextInt(3_000);
      DeliveryWay way = random.nextInt(8) == 0 ? null
          : new DeliveryWay("w", "", "", random.nextInt(4) == 0 ? 0 : random.nextInt(5_000), random.nextBoolean() ? null : (long) random.nextInt(60_000), true);
      List<BasketLine> basket = new ArrayList<>();
      Map<String, Pricing.Item> items = new HashMap<>();
      int lines = random.nextInt(12);
      for (int i = 0; i < lines; i++) {
        String sku = "s" + i, artist = "a" + random.nextInt(4);
        basket.add(new BasketLine(sku, 1 + random.nextInt(7)));
        if (random.nextInt(10) > 0) items.put(sku, new Pricing.Item(sku, "w" + i, "T" + i, "", "", artist, artist, random.nextLong(100_000_001), random.nextInt(8)));
      }
      Quote q = Pricing.quote(basket, items, way, settings(taxRate, 8, 5));

      long goods = 0, delivery = 0, tax = 0, total = 0;
      int count = 0;
      for (QuoteParcel p : q.parcels()) {
        assertThat(p.lines()).isNotEmpty().allMatch(l -> l.total() == l.price() * l.qty() && items.get(l.sku()).artistId().equals(p.artistId()));
        assertThat(p.goods()).isEqualTo(p.lines().stream().mapToLong(Line::total).sum());
        assertThat(p.total()).isEqualTo(p.goods() + p.delivery() + p.tax());
        // Halves up, said another way: 2 * tax * 10000 is within (exact - half, exact + half].
        BigInteger off = BigInteger.valueOf(p.tax()).multiply(BigInteger.valueOf(10_000)).subtract(BigInteger.valueOf(p.goods()).multiply(BigInteger.valueOf(taxRate)));
        assertThat(off.longValueExact()).isGreaterThan(-5_000).isLessThanOrEqualTo(5_000);
        assertThat(p.delivery()).isIn(0L, way == null ? 0L : way.price());
        goods += p.goods(); delivery += p.delivery(); tax += p.tax(); total += p.total();
        count += p.lines().stream().mapToInt(Line::qty).sum();
      }
      assertThat(List.of(q.goods(), q.delivery(), q.tax(), q.total())).isEqualTo(List.of(goods, delivery, tax, total));
      assertThat(q.count()).isEqualTo(count);
      assertThat(q.parcels().stream().map(QuoteParcel::artistId)).doesNotHaveDuplicates();
      assertThat(q.parcels().stream().mapToInt(p -> p.lines().size()).sum()).isEqualTo(items.size());
    }
  }
}
