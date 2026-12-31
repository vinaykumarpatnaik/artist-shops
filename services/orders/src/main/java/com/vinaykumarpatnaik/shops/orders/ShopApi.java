package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.common.Text;
import com.vinaykumarpatnaik.shops.orders.Shapes.Order;
import com.vinaykumarpatnaik.shops.orders.Shapes.OrderRequest;
import com.vinaykumarpatnaik.shops.orders.Shapes.Quote;
import com.vinaykumarpatnaik.shops.orders.Shapes.QuoteRequest;
import java.time.Clock;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** What a buyer can do. An order opens only with its own access key, never with its number alone. */
@RestController
class ShopApi {
  private static final String KEY = "X-Order-Key";

  record Placed(Order order, String access) {}

  record Find(String number, String email) {}

  record Opened(String id, String access) {}

  record Answer(Boolean accept) {}

  private final Checkout checkout;
  private final OrderDesk desk;
  private final OrderBook book;
  private final OrderKeys keys;
  private final Clock clock;

  ShopApi(Checkout checkout, OrderDesk desk, OrderBook book, OrderKeys keys, Clock clock) {
    this.checkout = checkout; this.desk = desk; this.book = book; this.keys = keys; this.clock = clock;
  }

  @PostMapping("/api/quote")
  Quote quote(@RequestBody QuoteRequest request) { return checkout.quote(request); }

  @PostMapping("/api/orders")
  @ResponseStatus(HttpStatus.CREATED)
  Placed place(@RequestBody OrderRequest request) {
    SavedOrder o = checkout.place(request);
    return new Placed(o.forBuyer(clock.millis()), keys.access(o.id()));
  }

  @PostMapping("/api/orders/find")
  Opened find(@RequestBody Find f) {
    String id = OrderKeys.readNumber(f.number());
    String email = Text.line(f.email(), 255).toLowerCase(Locale.ROOT);
    return (id == null || email.isEmpty() ? Optional.<SavedOrder>empty() : book.find(id))
        .filter(o -> !o.forgotten() && email.equals(o.customer().email())).map(o -> new Opened(o.id(), keys.access(o.id())))
        .orElseThrow(() -> new Problem(404, "not_found", "No order has that number and that email address. Check both and try again.", Map.of()));
  }

  @GetMapping("/api/orders/{id}")
  Map<String, Order> order(@PathVariable String id, @RequestHeader(name = KEY, required = false) String key) { return show(open(id, key)); }

  @PostMapping("/api/orders/{id}/confirm")
  Map<String, Order> confirm(@PathVariable String id, @RequestHeader(name = KEY, required = false) String key, @RequestBody Answer answer) {
    String order = open(id, key);
    if (answer.accept() == null) throw Problem.bad("Say whether to pay or not.");
    checkout.confirm(order, answer.accept());
    return show(order);
  }

  @PostMapping("/api/orders/{id}/cancel")
  Map<String, Order> cancel(@PathVariable String id, @RequestHeader(name = KEY, required = false) String key) {
    String order = open(id, key);
    desk.cancel(order);
    return show(order);
  }

  @PostMapping("/api/orders/{id}/forget")
  Map<String, Order> forget(@PathVariable String id, @RequestHeader(name = KEY, required = false) String key) {
    String order = open(id, key);
    desk.forget(order);
    return show(order);
  }

  /** The key is checked before the order is looked for, so a wrong key and a missing order can't be told apart. */
  private String open(String id, String key) {
    String order = OrderKeys.readNumber(id);
    if (order == null || !keys.opens(order, key)) throw missing();
    return order;
  }

  private Map<String, Order> show(String id) { return Map.of("order", book.find(id).orElseThrow(ShopApi::missing).forBuyer(clock.millis())); }

  private static Problem missing() { return Problem.missing("That order"); }
}
