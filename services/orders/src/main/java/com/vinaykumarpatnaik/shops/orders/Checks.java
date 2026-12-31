package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.common.Text;
import com.vinaykumarpatnaik.shops.orders.Shapes.Address;
import com.vinaykumarpatnaik.shops.orders.Shapes.BasketLine;
import com.vinaykumarpatnaik.shops.orders.Shapes.Customer;
import com.vinaykumarpatnaik.shops.orders.Shapes.DeliveryWay;
import com.vinaykumarpatnaik.shops.orders.Shapes.OrderRequest;
import com.vinaykumarpatnaik.shops.orders.Shapes.Settings;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** Turns what a browser sent into something safe to work with, or says which details to fix. */
final class Checks {
  private static final Pattern SKU = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._:-]{0,99}");
  private static final Pattern KEY = Pattern.compile("[A-Za-z0-9_-]{16,100}");
  /** More than any basket a person fills. Past the shop's own limit a line gets a problem instead, see Pricing. */
  private static final int MOST_LINES = 100;

  private Checks() {}

  /** The same thing listed twice becomes one line. */
  static List<BasketLine> lines(List<BasketLine> given) {
    if (given == null) return List.of();
    if (given.size() > MOST_LINES) throw Problem.bad("There are too many different things in the basket. Remove some to go on.");
    Map<String, Integer> all = new LinkedHashMap<>();
    for (BasketLine l : given) {
      if (l == null || l.sku() == null || !SKU.matcher(l.sku()).matches() || l.qty() == null || l.qty() < 1 || l.qty() > 999) {
        throw Problem.bad("Something in the basket could not be read. Remove it and add it again.");
      }
      all.merge(l.sku(), l.qty(), (a, b) -> Math.min(a + b, 999));
    }
    return all.entrySet().stream().map(e -> new BasketLine(e.getKey(), e.getValue())).toList();
  }

  static DeliveryWay way(String id, Settings settings) {
    return settings.delivery().stream().filter(w -> w.id().equals(id)).findFirst().orElse(null);
  }

  static OrderRequest order(OrderRequest r, Settings settings) {
    if (r == null || r.key() == null || !KEY.matcher(r.key()).matches()) throw Problem.bad("The request was not in the expected form.");
    List<BasketLine> lines = lines(r.lines());
    if (lines.isEmpty()) throw Problem.bad("Your basket is empty. Add something first.");
    DeliveryWay way = way(r.delivery(), settings);
    if (way == null) throw Problem.bad("Choose how you want to get your order.");
    if (r.pay() == null) throw Problem.bad("Choose how the practice payment should go.");
    if (r.total() == null || r.total() < 0) throw Problem.bad("The total could not be read. Open your basket again.");
    return new OrderRequest(r.key(), lines, way.id(), customer(r.customer(), way.address(), settings), r.total(), r.pay());
  }

  private static Customer customer(Customer given, boolean needsAddress, Settings settings) {
    Customer c = given == null ? Customer.NONE : given;
    Map<String, String> fields = new LinkedHashMap<>();
    String name = Text.line(c.name(), 100), email = Text.line(c.email(), 255).toLowerCase(Locale.ROOT);
    if (name.isEmpty()) fields.put("name", "Enter your name.");
    if (!Text.isEmail(email)) fields.put("email", "Enter an email address, like name@example.com.");
    Address address = null;
    // An address nobody asked for is not kept.
    if (needsAddress) {
      Address a = c.address() == null ? new Address("", "", "", "", "", "") : c.address();
      address = new Address(Text.line(a.street(), 120), Text.line(a.more(), 120), Text.line(a.city(), 80), Text.line(a.region(), 80),
          Text.line(a.postcode(), 16), Text.line(a.country(), 20).toUpperCase(Locale.ROOT));
      if (address.street().isEmpty()) fields.put("street", "Enter the street and number.");
      if (address.city().isEmpty()) fields.put("city", "Enter the town or city.");
      if (address.postcode().isEmpty()) fields.put("postcode", "Enter the ZIP code or postcode.");
      if (!settings.countries().contains(address.country())) fields.put("country", "Choose a country from the list.");
    }
    if (!fields.isEmpty()) throw Problem.fields(fields);
    return new Customer(name, email, Text.block(c.note(), 500), address);
  }
}
