package com.vinaykumarpatnaik.shops.orders;

import com.fasterxml.jackson.annotation.JsonValue;
import java.util.List;
import java.util.Locale;

/** The JSON shapes this service sends and receives. They mirror web/src/shared/types.ts. */
final class Shapes {
  private Shapes() {}

  enum ParcelState {
    WAITING, NEW, PACKED, SENT, DELIVERED, CANCELLED, RETURNED;

    @JsonValue String word() { return lower(this); }

    static ParcelState of(String word) { return valueOf(word.toUpperCase(Locale.ROOT)); }

    boolean closed() { return this == DELIVERED || this == CANCELLED || this == RETURNED; }
  }

  /** What an artist can do with a parcel, from which states, and where it leads. A step that is not here can't happen. */
  enum Step {
    CANCEL(ParcelState.CANCELLED, ParcelState.WAITING, ParcelState.NEW, ParcelState.PACKED),
    PACK(ParcelState.PACKED, ParcelState.NEW),
    SEND(ParcelState.SENT, ParcelState.PACKED),
    DELIVER(ParcelState.DELIVERED, ParcelState.SENT),
    RETURN(ParcelState.RETURNED, ParcelState.SENT, ParcelState.DELIVERED);

    final ParcelState to;
    private final List<ParcelState> from;

    Step(ParcelState to, ParcelState... from) { this.to = to; this.from = List.of(from); }

    @JsonValue String word() { return lower(this); }

    boolean possible(ParcelState now) { return from.contains(now); }

    static List<Step> from(ParcelState now) { return List.of(values()).stream().filter(s -> s.possible(now)).toList(); }
  }

  enum OrderState {
    WAITING, PAID, CANCELLED;

    @JsonValue String word() { return lower(this); }

    static OrderState of(String word) { return valueOf(word.toUpperCase(Locale.ROOT)); }
  }

  enum Can {
    CONFIRM, CANCEL, FORGET;

    @JsonValue String word() { return lower(this); }
  }

  enum Pay {
    APPROVE, DECLINE, ASK;

    @JsonValue String word() { return lower(this); }

    static Pay of(String word) { return valueOf(word.toUpperCase(Locale.ROOT)); }
  }

  enum Trouble {
    GONE, SOLD_OUT, FEWER;

    @JsonValue String word() { return lower(this); }
  }

  private static String lower(Enum<?> e) { return e.name().toLowerCase(Locale.ROOT); }

  record DeliveryWay(String id, String name, String note, long price, Long freeFrom, boolean address) {}

  record Settings(String name, boolean demo, String currency, String locale, String timeZone, List<String> countries,
      List<DeliveryWay> delivery, String taxName, int taxRate, int maxLines, int maxEach) {}

  record BasketLine(String sku, Integer qty) {}

  record Line(String sku, String workId, String title, String label, String image, long price, int qty, long total) {}

  record QuoteProblem(String sku, Trouble code, String message, int most) {}

  record QuoteParcel(String artistId, String artistName, List<Line> lines, long goods, long delivery, long tax, long total, Long toFree) {}

  record Quote(List<QuoteParcel> parcels, int count, long goods, long delivery, long tax, long total, String currency, List<QuoteProblem> problems) {}

  record Address(String street, String more, String city, String region, String postcode, String country) {
    /** Keeps the details out of any log line or error message. */
    @Override public String toString() { return "Address"; }
  }

  record Customer(String name, String email, String note, Address address) {
    static final Customer NONE = new Customer("", "", "", null);

    @Override public String toString() { return "Customer"; }
  }

  record QuoteRequest(List<BasketLine> lines, String delivery) {}

  record OrderRequest(String key, List<BasketLine> lines, String delivery, Customer customer, Long total, Pay pay) {}

  record ParcelEvent(long at, String what, String note) {}

  record Parcel(String id, String orderId, String artistId, String artistName, ParcelState state, int version, long placedAt, List<Line> lines,
      long goods, long delivery, long tax, long total, long refunded, String tracking, List<ParcelEvent> events, List<Step> can) {}

  record Order(String id, OrderState state, long placedAt, Customer customer, boolean forgotten, String deliveryId, String deliveryName,
      long goods, long delivery, long tax, long total, long refunded, String currency, boolean needsConfirm, List<Parcel> parcels, List<Can> can) {}

  /** The buyer as an artist sees them. There is no email address here on purpose. */
  record ShipTo(String name, String note, Address address) {
    @Override public String toString() { return "ShipTo"; }
  }

  record StudioParcel(String id, String orderId, String artistId, String artistName, ParcelState state, int version, long placedAt, List<Line> lines,
      long goods, long delivery, long tax, long total, long refunded, String tracking, List<ParcelEvent> events, List<Step> can,
      long fee, long earns, ShipTo customer, String deliveryName, boolean forgotten) {}

  record Day(String day, int orders, long total) {}

  record StudioSales(int toSend, long earned30, int orders30, List<Day> days) {}

  record OfficeSales(long today, long sold30, long fees30, int orders30, int toSend, List<StudioParcel> late, List<Day> days) {}

  record Page<T>(List<T> items, String next) {}
}
