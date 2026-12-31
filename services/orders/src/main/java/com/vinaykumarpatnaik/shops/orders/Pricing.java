package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.common.Money;
import com.vinaykumarpatnaik.shops.orders.Shapes.BasketLine;
import com.vinaykumarpatnaik.shops.orders.Shapes.DeliveryWay;
import com.vinaykumarpatnaik.shops.orders.Shapes.Line;
import com.vinaykumarpatnaik.shops.orders.Shapes.Quote;
import com.vinaykumarpatnaik.shops.orders.Shapes.QuoteParcel;
import com.vinaykumarpatnaik.shops.orders.Shapes.QuoteProblem;
import com.vinaykumarpatnaik.shops.orders.Shapes.Settings;
import com.vinaykumarpatnaik.shops.orders.Shapes.Trouble;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.ToLongFunction;

/**
 * The one place where a basket is priced. The browser sends what and how many, never how much.
 * contract/pricing-cases.json holds worked examples that this class and the browser demo both have to meet.
 */
final class Pricing {
  private Pricing() {}

  /** A choice as the gallery sells it now. */
  record Item(String sku, String workId, String title, String label, String image, String artistId, String artistName, long price, int stock) {}

  /** @param way null while the buyer has not picked one yet: delivery is then left out of the sums */
  static Quote quote(List<BasketLine> basket, Map<String, Item> items, DeliveryWay way, Settings settings) {
    List<QuoteProblem> problems = new ArrayList<>();
    Map<String, List<Line>> byArtist = new LinkedHashMap<>();
    Map<String, String> names = new LinkedHashMap<>();
    int place = 0;
    for (BasketLine asked : basket) {
      Item item = items.get(asked.sku());
      if (item == null) {
        problems.add(new QuoteProblem(asked.sku(), Trouble.GONE, "This is no longer for sale. Remove it to go on.", 0));
        continue;
      }
      QuoteProblem problem = problem(asked, item, ++place, settings);
      if (problem != null) problems.add(problem);
      // A line with a problem stays in the basket as asked, so the buyer sees what to change.
      byArtist.computeIfAbsent(item.artistId(), a -> new ArrayList<>()).add(new Line(item.sku(), item.workId(), item.title(), item.label(),
          item.image(), item.price(), asked.qty(), Math.multiplyExact(item.price(), (long) asked.qty())));
      names.put(item.artistId(), item.artistName());
    }
    List<QuoteParcel> parcels = byArtist.entrySet().stream().map(e -> parcel(e.getKey(), names.get(e.getKey()), e.getValue(), way, settings.taxRate())).toList();
    int count = parcels.stream().flatMap(p -> p.lines().stream()).mapToInt(Line::qty).sum();
    return new Quote(parcels, count, sum(parcels, QuoteParcel::goods), sum(parcels, QuoteParcel::delivery), sum(parcels, QuoteParcel::tax),
        sum(parcels, QuoteParcel::total), settings.currency(), problems);
  }

  private static QuoteParcel parcel(String artistId, String artistName, List<Line> lines, DeliveryWay way, int taxRate) {
    long goods = sum(lines, Line::total);
    long price = way == null ? 0 : way.price();
    boolean canBeFree = price > 0 && way.freeFrom() != null;
    boolean free = canBeFree && goods >= way.freeFrom();
    long delivery = free ? 0 : price;
    long tax = Money.portion(goods, taxRate);
    return new QuoteParcel(artistId, artistName, lines, goods, delivery, tax, goods + delivery + tax, canBeFree && !free ? way.freeFrom() - goods : null);
  }

  private static QuoteProblem problem(BasketLine asked, Item item, int place, Settings settings) {
    String sku = asked.sku(), title = item.title();
    if (item.stock() <= 0) return new QuoteProblem(sku, Trouble.SOLD_OUT, title + " has sold out. Remove it to go on.", 0);
    if (place > settings.maxLines()) {
      return new QuoteProblem(sku, Trouble.FEWER, "An order can hold up to " + settings.maxLines() + " different things. Remove " + title + " to go on.", 0);
    }
    int most = Math.min(item.stock(), settings.maxEach());
    if (asked.qty() <= most) return null;
    return new QuoteProblem(sku, Trouble.FEWER, item.stock() > settings.maxEach()
        ? "You can order up to " + most + " of " + title + "."
        : "Only " + most + " of " + title + (most == 1 ? " is" : " are") + " left.", most);
  }

  static <T> long sum(List<T> list, ToLongFunction<T> of) {
    long n = 0;
    for (T t : list) n = Math.addExact(n, of.applyAsLong(t));
    return n;
  }
}
