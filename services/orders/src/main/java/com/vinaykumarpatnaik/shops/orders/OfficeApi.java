package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.common.SignedIn;
import com.vinaykumarpatnaik.shops.common.Text;
import com.vinaykumarpatnaik.shops.orders.Shapes.OfficeSales;
import com.vinaykumarpatnaik.shops.orders.Shapes.Order;
import com.vinaykumarpatnaik.shops.orders.Shapes.Page;
import com.vinaykumarpatnaik.shops.orders.Shapes.StudioParcel;
import com.vinaykumarpatnaik.shops.orders.StudioApi.RefundRequest;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** What the owner of the gallery can do: see every order, and give money back. */
@RestController
@RequestMapping("/api/office")
class OfficeApi {
  private final SignedIn signedIn;
  private final OrderBook book;
  private final OrderDesk desk;
  private final Sales sales;
  private final Words words;
  private final Clock clock;

  OfficeApi(SignedIn signedIn, OrderBook book, OrderDesk desk, Sales sales, Words words, Clock clock) {
    this.signedIn = signedIn; this.book = book; this.desk = desk; this.sales = sales; this.words = words; this.clock = clock;
  }

  @GetMapping("/orders")
  Page<Order> orders(@RequestParam(defaultValue = "") String q, @RequestParam(defaultValue = "") String before) {
    signedIn.owner();
    Page<SavedOrder> page = book.orders(Text.line(q, 100), before);
    return new Page<>(page.items().stream().map(o -> o.forBuyer(clock.millis())).toList(), page.next());
  }

  @GetMapping("/orders/{id}")
  Map<String, Order> order(@PathVariable String id) {
    signedIn.owner();
    String number = OrderKeys.readNumber(id);
    if (number == null) throw Problem.missing("That order");
    return Map.of("order", book.find(number).orElseThrow(() -> Problem.missing("That order")).forBuyer(clock.millis()));
  }

  @PostMapping("/parcels/{id}/refund")
  Map<String, StudioParcel> refund(@PathVariable String id, @RequestBody RefundRequest r) {
    signedIn.owner();
    if (r.amount() == null || r.version() == null) throw Problem.bad("The request was not in the expected form.");
    desk.refund(null, id, r.amount(), r.version(), words.locale());
    return Map.of("parcel", book.studioParcels(List.of(id)).getFirst());
  }

  @GetMapping("/sales")
  OfficeSales sales() {
    signedIn.owner();
    return sales.office();
  }
}
