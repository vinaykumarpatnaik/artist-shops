package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.orders.SavedOrder.SavedParcel;
import com.vinaykumarpatnaik.shops.orders.Shapes.Address;
import com.vinaykumarpatnaik.shops.orders.Shapes.Customer;
import com.vinaykumarpatnaik.shops.orders.Shapes.Line;
import com.vinaykumarpatnaik.shops.orders.Shapes.OrderState;
import com.vinaykumarpatnaik.shops.orders.Shapes.Page;
import com.vinaykumarpatnaik.shops.orders.Shapes.ParcelEvent;
import com.vinaykumarpatnaik.shops.orders.Shapes.ParcelState;
import com.vinaykumarpatnaik.shops.orders.Shapes.Pay;
import com.vinaykumarpatnaik.shops.orders.Shapes.StudioParcel;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Reads orders and parcels. Every query for an artist carries that artist's id. */
@Component
class OrderBook {
  static final int PAGE = 25;
  private static final Pattern PARCEL = Pattern.compile("([0-9A-Z]{5}-[0-9A-Z]{5})-[0-9]{1,3}");
  private static final Pattern PLACE = Pattern.compile("([0-9]{1,15})\\.([0-9A-Z-]{11,15})");

  private final JdbcClient db;

  OrderBook(JdbcClient db) { this.db = db; }

  Optional<SavedOrder> find(String id) {
    return load(List.of(id)).stream().findFirst();
  }

  /** Every change to an order or to one of its parcels locks the order first, so two changes always take turns. */
  Optional<SavedOrder> lock(String id) {
    return db.sql("select id from orders where id = :id for update").param("id", id).query(String.class).optional().flatMap(this::find);
  }

  /** The order a parcel id belongs to, or null when it is no parcel id. */
  static String orderOf(String parcelId) {
    Matcher m = PARCEL.matcher(parcelId);
    return m.matches() ? m.group(1) : null;
  }

  /** One artist's own parcel. Someone else's looks the same as one that does not exist. */
  Optional<StudioParcel> parcel(String artistId, String parcelId) {
    String order = orderOf(parcelId);
    return order == null ? Optional.empty() : find(order).flatMap(o -> o.parcels().stream()
        .filter(p -> p.id().equals(parcelId) && p.artistId().equals(artistId)).findFirst().map(o::forArtist));
  }

  Page<StudioParcel> parcels(String artistId, ParcelState state, String before) {
    Place place = Place.read(before);
    List<String> ids = db.sql("""
        select id from parcels where artist_id = :artist and (:state = '' or state = :state)
          and (placed_at, id) < (:at, :id) order by placed_at desc, id desc limit :most""")
        .param("artist", artistId).param("state", state == null ? "" : state.word())
        .param("at", place.at()).param("id", place.id()).param("most", PAGE + 1).query(String.class).list();
    return page(ids, this::studioParcels, p -> new Place(p.placedAt(), p.id()));
  }

  /** The given parcels, in the given order. */
  List<StudioParcel> studioParcels(List<String> ids) {
    Map<String, StudioParcel> found = new HashMap<>();
    for (SavedOrder o : load(ids.stream().map(OrderBook::orderOf).distinct().toList())) {
      for (SavedParcel p : o.parcels()) found.put(p.id(), o.forArtist(p));
    }
    return ids.stream().map(found::get).toList();
  }

  /** @param q an order number, or part of a buyer's name or email address, or of an artist's name */
  Page<SavedOrder> orders(String q, String before) {
    Place place = Place.read(before);
    String number = OrderKeys.readNumber(q);
    List<String> ids = db.sql("""
        select o.id from orders o where (o.placed_at, o.id) < (:at, :id)
          and (:q = '' or o.id = :number or lower(o.name) like :like or lower(o.email) like :like or lower(o.id) like :like
            or exists (select 1 from parcels p where p.order_id = o.id and lower(p.artist_name) like :like))
        order by o.placed_at desc, o.id desc limit :most""")
        .param("at", place.at()).param("id", place.id()).param("q", q).param("number", number == null ? "" : number)
        .param("like", "%" + q.toLowerCase(Locale.ROOT).replaceAll("([\\\\%_])", "\\\\$1") + "%")
        .param("most", PAGE + 1).query(String.class).list();
    return page(ids, this::load, o -> new Place(o.placedAt(), o.id()));
  }

  private static <T> Page<T> page(List<String> ids, Function<List<String>, List<T>> load, Function<T, Place> placeOf) {
    List<T> items = load.apply(ids.subList(0, Math.min(PAGE, ids.size())));
    return new Page<>(items, ids.size() > PAGE ? placeOf.apply(items.getLast()).toString() : null);
  }

  /** Where the next page starts: the time and id of the last row shown. */
  private record Place(long at, String id) {
    static Place read(String before) {
      if (before == null || before.isEmpty()) return new Place(Long.MAX_VALUE, "");
      Matcher m = PLACE.matcher(before);
      if (!m.matches()) throw Problem.bad("That page could not be read. Start again from the first one.");
      return new Place(Long.parseLong(m.group(1)), m.group(2));
    }

    @Override public String toString() { return at + "." + id; }
  }

  /** Loads whole orders with four queries, however many there are. Newest first. */
  List<SavedOrder> load(Collection<String> ids) {
    if (ids.isEmpty()) return List.of();
    Map<String, List<Line>> lines = new HashMap<>();
    db.sql("select * from parcel_lines where parcel_id in (select id from parcels where order_id in (:ids)) order by parcel_id, position").param("ids", ids)
        .query((ResultSet r) -> { lines.computeIfAbsent(r.getString("parcel_id"), k -> new ArrayList<>()).add(line(r)); });
    Map<String, List<ParcelEvent>> events = new HashMap<>();
    db.sql("select * from parcel_events where parcel_id in (select id from parcels where order_id in (:ids)) order by id").param("ids", ids)
        .query((ResultSet r) -> {
          events.computeIfAbsent(r.getString("parcel_id"), k -> new ArrayList<>()).add(new ParcelEvent(r.getLong("at"), r.getString("what"), r.getString("note")));
        });
    Map<String, List<SavedParcel>> parcels = db.sql("select * from parcels where order_id in (:ids) order by order_id, number").param("ids", ids)
        .query((r, n) -> parcel(r, lines, events)).list().stream().collect(Collectors.groupingBy(SavedParcel::orderId));
    return db.sql("select * from orders where id in (:ids) order by placed_at desc, id desc").param("ids", ids)
        .query((r, n) -> order(r, parcels.getOrDefault(r.getString("id"), List.of()))).list();
  }

  private static SavedOrder order(ResultSet r, List<SavedParcel> parcels) throws SQLException {
    boolean forgotten = r.getBoolean("forgotten");
    Address address = r.getString("street") == null ? null : new Address(r.getString("street"), r.getString("more"), r.getString("city"),
        r.getString("region"), r.getString("postcode"), r.getString("country"));
    Customer customer = forgotten ? Customer.NONE : new Customer(r.getString("name"), r.getString("email"), r.getString("note"), address);
    return new SavedOrder(r.getString("id"), OrderState.of(r.getString("state")), r.getLong("placed_at"), r.getLong("expires_at"),
        r.getObject("paid_at", Long.class), r.getBoolean("needs_confirm"), Pay.of(r.getString("pay")), customer, forgotten,
        r.getString("delivery_id"), r.getString("delivery_name"), r.getString("currency"), parcels);
  }

  private static SavedParcel parcel(ResultSet r, Map<String, List<Line>> lines, Map<String, List<ParcelEvent>> events) throws SQLException {
    String id = r.getString("id");
    return new SavedParcel(id, r.getString("order_id"), r.getString("artist_id"), r.getString("artist_name"), ParcelState.of(r.getString("state")),
        r.getInt("version"), r.getLong("placed_at"), r.getLong("goods"), r.getLong("delivery"), r.getLong("tax"), r.getLong("total"), r.getLong("fee"),
        r.getLong("refunded"), r.getString("tracking"), lines.getOrDefault(id, List.of()), events.getOrDefault(id, List.of()));
  }

  private static Line line(ResultSet r) throws SQLException {
    return new Line(r.getString("sku"), r.getString("work_id"), r.getString("title"), r.getString("label"), r.getString("image"), r.getLong("price"),
        r.getInt("qty"), r.getLong("total"));
  }
}
