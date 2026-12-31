package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.common.SignedIn;
import com.vinaykumarpatnaik.shops.common.Text;
import com.vinaykumarpatnaik.shops.orders.Shapes.Page;
import com.vinaykumarpatnaik.shops.orders.Shapes.ParcelState;
import com.vinaykumarpatnaik.shops.orders.Shapes.Step;
import com.vinaykumarpatnaik.shops.orders.Shapes.StudioParcel;
import com.vinaykumarpatnaik.shops.orders.Shapes.StudioSales;
import java.util.Arrays;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** What an artist can do with their own parcels. The artist's id always comes from the sign-in, never from the request. */
@RestController
@RequestMapping("/api/studio")
class StudioApi {
  record StepRequest(Step step, Integer version, String tracking, Boolean restock) {}

  record RefundRequest(Long amount, Integer version) {}

  private final SignedIn signedIn;
  private final OrderBook book;
  private final OrderDesk desk;
  private final Sales sales;
  private final Words words;

  StudioApi(SignedIn signedIn, OrderBook book, OrderDesk desk, Sales sales, Words words) {
    this.signedIn = signedIn; this.book = book; this.desk = desk; this.sales = sales; this.words = words;
  }

  /** A state nobody knows is ignored, like every filter. */
  @GetMapping("/parcels")
  Page<StudioParcel> parcels(@RequestParam(defaultValue = "") String state, @RequestParam(defaultValue = "") String before) {
    String me = signedIn.artist().artistId();
    return book.parcels(me, Arrays.stream(ParcelState.values()).filter(s -> s.word().equals(state)).findFirst().orElse(null), before);
  }

  @GetMapping("/parcels/{id}")
  Map<String, StudioParcel> parcel(@PathVariable String id) { return show(signedIn.artist().artistId(), id); }

  @PostMapping("/parcels/{id}/step")
  Map<String, StudioParcel> step(@PathVariable String id, @RequestBody StepRequest r) {
    String me = signedIn.artist().artistId();
    if (r.step() == null || r.version() == null) throw Problem.bad("The request was not in the expected form.");
    desk.step(me, id, r.step(), r.version(), Text.line(r.tracking(), 100), !Boolean.FALSE.equals(r.restock()));
    return show(me, id);
  }

  @PostMapping("/parcels/{id}/refund")
  Map<String, StudioParcel> refund(@PathVariable String id, @RequestBody RefundRequest r) {
    String me = signedIn.artist().artistId();
    if (r.amount() == null || r.version() == null) throw Problem.bad("The request was not in the expected form.");
    desk.refund(me, id, r.amount(), r.version(), words.locale());
    return show(me, id);
  }

  @GetMapping("/sales")
  StudioSales sales() { return sales.studio(signedIn.artist().artistId()); }

  private Map<String, StudioParcel> show(String me, String id) {
    return Map.of("parcel", book.parcel(me, id).orElseThrow(() -> Problem.missing("That parcel")));
  }
}
