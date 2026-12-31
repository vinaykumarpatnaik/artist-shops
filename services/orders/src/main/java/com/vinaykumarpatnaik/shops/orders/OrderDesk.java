package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.common.Money;
import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.orders.SavedOrder.SavedParcel;
import com.vinaykumarpatnaik.shops.orders.Shapes.Address;
import com.vinaykumarpatnaik.shops.orders.Shapes.BasketLine;
import com.vinaykumarpatnaik.shops.orders.Shapes.Customer;
import com.vinaykumarpatnaik.shops.orders.Shapes.DeliveryWay;
import com.vinaykumarpatnaik.shops.orders.Shapes.Line;
import com.vinaykumarpatnaik.shops.orders.Shapes.OrderRequest;
import com.vinaykumarpatnaik.shops.orders.Shapes.OrderState;
import com.vinaykumarpatnaik.shops.orders.Shapes.ParcelState;
import com.vinaykumarpatnaik.shops.orders.Shapes.Quote;
import com.vinaykumarpatnaik.shops.orders.Shapes.QuoteParcel;
import com.vinaykumarpatnaik.shops.orders.Shapes.Step;
import java.sql.Types;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Every change to an order. Each method is one transaction: it locks the order, checks that the change is still possible,
 * writes it, and puts what the gallery and the payment provider have to know in the outbox. No method calls anyone else.
 */
@Component
class OrderDesk {
  private static final Logger log = LoggerFactory.getLogger(OrderDesk.class);
  static final Duration TIME_TO_PAY = Duration.ofMinutes(30);

  /** A checkout that was started: which order it stands for, and whether its payment got an answer. */
  record Started(String orderId, String mark, long startedAt, boolean done) {}

  private final JdbcClient db;
  private final OrderBook book;
  private final Outbox outbox;
  private final Clock clock;
  private final int platformFee;

  OrderDesk(JdbcClient db, OrderBook book, Outbox outbox, Clock clock, OrderSettings settings) {
    this.db = db; this.book = book; this.outbox = outbox; this.clock = clock; this.platformFee = settings.platformFee();
  }

  // Checkout

  /** True for the one request that gets to work on this checkout key. */
  @Transactional
  boolean claim(String key, String orderId, String mark) {
    return db.sql("insert into checkouts (key, order_id, mark, started_at) values (:key, :id, :mark, :now) on conflict do nothing")
        .param("key", key).param("id", orderId).param("mark", mark).param("now", clock.millis()).update() == 1;
  }

  Optional<Started> started(String key) {
    return db.sql("select order_id, mark, started_at, done from checkouts where key = :key").param("key", key)
        .query((r, n) -> new Started(r.getString(1), r.getString(2), r.getLong(3), r.getBoolean(4))).optional();
  }

  /** True when this request may finish a checkout whose own request went away half-way. */
  @Transactional
  boolean takeOver(String key, Started seen) {
    return db.sql("update checkouts set started_at = :now where key = :key and order_id = :id and started_at = :seen and not done")
        .param("now", clock.millis()).param("key", key).param("id", seen.orderId()).param("seen", seen.startedAt()).update() == 1;
  }

  /** Lets the next request with this key go on at once, after a payment provider gave no answer. */
  @Transactional
  void letGo(String orderId) {
    db.sql("update checkouts set started_at = 0 where order_id = :id and not done").param("id", orderId).update();
  }

  /** Marks a checkout as answered: from now on its key only gives back its order. */
  @Transactional
  void finished(String orderId) { db.sql("update checkouts set done = true where order_id = :id").param("id", orderId).update(); }

  /** Checkouts whose request went away before there was an order. */
  List<String> brokenOffBefore(long time) {
    return db.sql("select order_id from checkouts c where not done and started_at < :time and not exists (select 1 from orders o where o.id = c.order_id) limit 500")
        .param("time", time).query(String.class).list();
  }

  /** Orders that nobody paid for in time. */
  List<String> unpaidBefore(long time) {
    return db.sql("select id from orders where state = 'waiting' and expires_at <= :time order by expires_at limit 500").param("time", time).query(String.class).list();
  }

  /** Ends a checkout that made no order. Its key is free again, and anything the gallery may be holding for it goes back. */
  @Transactional
  void abandon(String orderId) {
    db.sql("delete from checkouts where order_id = :id and not exists (select 1 from orders where id = :id)").param("id", orderId).update();
    outbox.release(orderId, null);
  }

  /** @return false when this checkout was given up meanwhile, because it took too long */
  @Transactional
  boolean save(String orderId, OrderRequest asked, Quote quote, DeliveryWay way) {
    boolean ours = db.sql("select 1 from checkouts where order_id = :id and not done for update").param("id", orderId).query(Integer.class).optional().isPresent();
    if (!ours) return false;
    long now = clock.millis();
    Customer c = asked.customer();
    Address a = c.address();
    db.sql("""
        insert into orders (id, state, placed_at, expires_at, pay, delivery_id, delivery_name, currency, name, email, note, street, more, city, region, postcode, country)
        values (:id, 'waiting', :now, :expires, :pay, :way, :wayName, :currency, :name, :email, :note, :street, :more, :city, :region, :postcode, :country)""")
        .param("id", orderId).param("now", now).param("expires", now + TIME_TO_PAY.toMillis()).param("pay", asked.pay().word())
        .param("way", way.id()).param("wayName", way.name()).param("currency", quote.currency())
        .param("name", c.name()).param("email", c.email()).param("note", c.note())
        .param("street", a == null ? null : a.street()).param("more", a == null ? null : a.more()).param("city", a == null ? null : a.city())
        .param("region", a == null ? null : a.region()).param("postcode", a == null ? null : a.postcode()).param("country", a == null ? null : a.country())
        .update();
    int number = 0;
    for (QuoteParcel p : quote.parcels()) {
      String parcelId = orderId + "-" + ++number;
      db.sql("""
          insert into parcels (id, order_id, number, artist_id, artist_name, state, placed_at, goods, delivery, tax, total, fee)
          values (:id, :order, :number, :artist, :artistName, 'waiting', :now, :goods, :delivery, :tax, :total, :fee)""")
          .param("id", parcelId).param("order", orderId).param("number", number).param("artist", p.artistId()).param("artistName", p.artistName())
          .param("now", now).param("goods", p.goods()).param("delivery", p.delivery()).param("tax", p.tax()).param("total", p.total())
          .param("fee", Money.portion(p.goods(), platformFee)).update();
      int position = 0;
      for (Line l : p.lines()) {
        db.sql("""
            insert into parcel_lines (parcel_id, position, sku, work_id, title, label, image, price, qty, total)
            values (:parcel, :position, :sku, :work, :title, :label, :image, :price, :qty, :total)""")
            .param("parcel", parcelId).param("position", ++position).param("sku", l.sku()).param("work", l.workId()).param("title", l.title())
            .param("label", l.label()).param("image", l.image()).param("price", l.price()).param("qty", l.qty()).param("total", l.total()).update();
      }
      tell(parcelId, "Ordered", "");
    }
    return true;
  }

  /** Takes a declined order away again, as if it had never been placed. */
  @Transactional
  void discard(String orderId) {
    int gone = db.sql("delete from orders where id = :id and state = 'waiting' and paid_at is null").param("id", orderId).update();
    if (gone == 1) abandon(orderId);
  }

  // Payment

  /** Writes down what the payment provider said. Safe to repeat, and safe when it comes too late. */
  @Transactional
  void settle(String orderId, Payments.Answer answer) {
    finished(orderId);
    SavedOrder o = book.lock(orderId).orElse(null);
    if (o == null || o.paidAt() != null) return;
    switch (answer) {
      case ASK -> {
        if (o.state() == OrderState.WAITING) db.sql("update orders set needs_confirm = true where id = :id").param("id", orderId).update();
      }
      case DECLINED -> {
        if (o.state() == OrderState.WAITING) cancelAll(o, "The payment was declined. Nothing was charged.");
      }
      case APPROVED -> approved(o);
    }
  }

  private void approved(SavedOrder o) {
    db.sql("update orders set paid_at = :now, needs_confirm = false where id = :id").param("now", clock.millis()).param("id", o.id()).update();
    boolean any = false;
    for (SavedParcel p : o.parcels()) {
      if (p.state() == ParcelState.WAITING) {
        move(p, ParcelState.NEW, 0, "Paid", "");
        any = true;
      } else {
        // Cancelled while the payment was still on its way, so this part of the money goes straight back.
        move(p, p.state(), p.left(), "Refunded", "The payment came after this was cancelled, so it was given back.");
      }
    }
    if (!any) return;
    db.sql("update orders set state = 'paid' where id = :id").param("id", o.id()).update();
    outbox.keep(o.id());
  }

  /** Cancels an order that nobody paid for in time. */
  @Transactional
  void expire(String orderId) {
    SavedOrder o = book.lock(orderId).orElse(null);
    if (o != null && o.state() == OrderState.WAITING && o.expiresAt() <= clock.millis()) cancelAll(o, "It was not paid within 30 minutes. Nothing was charged.");
  }

  // Buyer

  @Transactional
  void cancel(String orderId) {
    SavedOrder o = book.lock(orderId).orElseThrow(() -> Problem.missing("That order"));
    if (!o.canCancel()) {
      throw wrongStep(o.state() == OrderState.CANCELLED ? "This order is already cancelled." : "This order is already being packed, so it can't be cancelled here.");
    }
    cancelAll(o, "Cancelled by the buyer.");
  }

  @Transactional
  void forget(String orderId) {
    SavedOrder o = book.lock(orderId).orElseThrow(() -> Problem.missing("That order"));
    if (o.forgotten()) return;
    if (!o.closed()) throw wrongStep("Your details are still needed to deliver this order. You can erase them once every parcel is delivered or cancelled.");
    erase(orderId);
  }

  /** Erases the buyer from orders that were closed before the given time. Gives back how many. */
  @Transactional
  int forgetClosedBefore(long time) {
    List<String> ids = db.sql("select id from orders where not forgotten and closed_at < :time order by closed_at limit 500 for update skip locked")
        .param("time", time).query(String.class).list();
    ids.forEach(this::erase);
    return ids.size();
  }

  /** The mark was made from the same details, and a tracking number leads to an address, so both go too. */
  private void erase(String orderId) {
    db.sql("""
        update orders set forgotten = true, name = null, email = null, note = null,
          street = null, more = null, city = null, region = null, postcode = null, country = null where id = :id""").param("id", orderId).update();
    db.sql("update parcels set tracking = '' where order_id = :id").param("id", orderId).update();
    db.sql("update checkouts set mark = null where order_id = :id").param("id", orderId).update();
  }

  // Artist and owner

  /** @param artistId the signed-in artist's own id. A parcel of someone else looks like one that does not exist. */
  @Transactional
  void step(String artistId, String parcelId, Step step, int version, String tracking, boolean restock) {
    SavedOrder o = orderWith(parcelId);
    SavedParcel p = parcelOf(o, artistId, parcelId, version);
    if (!step.possible(p.state())) {
      throw wrongStep("This parcel is " + SAID.get(p.state()) + " now, so that is no longer possible.");
    }
    switch (step) {
      case PACK -> move(p, step.to, 0, "Packed", "");
      case SEND -> {
        db.sql("update parcels set tracking = :tracking where id = :id").param("tracking", o.forgotten() ? "" : tracking).param("id", p.id()).update();
        move(p, step.to, 0, "Sent", "");
      }
      case DELIVER -> move(p, step.to, 0, "Delivered", "");
      case CANCEL -> {
        move(p, step.to, o.paidAt() == null ? 0 : p.left(), "Cancelled", o.paidAt() == null ? "Cancelled by the artist. Nothing was charged." : "Cancelled by the artist. The payment was given back.");
        outbox.release(o.id(), basket(p));
      }
      case RETURN -> {
        move(p, step.to, p.left(), "Returned", "The payment was given back.");
        if (restock) outbox.release(o.id(), basket(p));
      }
    }
    finish(o);
  }

  /**
   * Gives part of the money back.
   *
   * @param artistId null for the owner, who may do this for any parcel
   * @param locale how the gallery writes amounts
   */
  @Transactional
  void refund(String artistId, String parcelId, long amount, int version, Locale locale) {
    SavedOrder o = orderWith(parcelId);
    SavedParcel p = parcelOf(o, artistId, parcelId, version);
    if (o.paidAt() == null) throw wrongStep("This parcel was not paid for, so there is nothing to give back.");
    if (p.left() == 0) throw wrongStep("Everything for this parcel was already given back.");
    if (amount < 1 || amount > p.left()) {
      throw Problem.fields(Map.of("amount", "Enter an amount above zero, up to " + Words.money(p.left(), o.currency(), locale) + "."));
    }
    move(p, p.state(), amount, "Refunded", Words.money(amount, o.currency(), locale) + " given back by the " + (artistId == null ? "gallery" : "artist") + ".");
  }

  /** The gallery had already let go of the pieces, so they may be sold. What was not posted yet is cancelled and paid back. */
  @Transactional
  void holdLost(String orderId) {
    SavedOrder o = book.lock(orderId).orElse(null);
    if (o == null || o.paidAt() == null) return;
    for (SavedParcel p : o.parcels()) {
      if (p.state() == ParcelState.NEW || p.state() == ParcelState.PACKED) {
        move(p, ParcelState.CANCELLED, p.left(), "Cancelled", "The gallery could no longer hold this work for you. The payment was given back.");
      } else if (!p.state().closed() || p.state() == ParcelState.DELIVERED) {
        log.warn("Parcel {} was posted although its hold was lost. The stock count of its works needs a look.", p.id());
      }
    }
    finish(o);
  }

  // Shared

  private void cancelAll(SavedOrder o, String why) {
    for (SavedParcel p : o.parcels()) {
      if (!p.state().closed()) move(p, ParcelState.CANCELLED, o.paidAt() == null ? 0 : p.left(), "Cancelled", o.paidAt() == null ? why : why + " The payment was given back.");
    }
    outbox.release(o.id(), null);
    finish(o);
  }

  /** Changes one parcel, writes it into its history, and orders the refund if money goes back. */
  private void move(SavedParcel p, ParcelState to, long back, String what, String note) {
    db.sql("update parcels set state = :state, refunded = refunded + :back, version = version + 1 where id = :id")
        .param("state", to.word()).param("back", back).param("id", p.id()).update();
    tell(p.id(), what, note);
    if (back > 0) outbox.refund(p.orderId(), p.id() + ":" + (p.version() + 1), back);
  }

  private void tell(String parcelId, String what, String note) {
    db.sql("insert into parcel_events (parcel_id, at, what, note) values (:id, :now, :what, :note)")
        .param("id", parcelId).param("now", clock.millis()).param("what", what).param("note", note).update();
  }

  /** Brings the order in line with its parcels. */
  private void finish(SavedOrder before) {
    SavedOrder o = book.find(before.id()).orElseThrow();
    boolean cancelled = o.parcels().stream().allMatch(p -> p.state() == ParcelState.CANCELLED);
    db.sql("update orders set state = :state, closed_at = :closed, needs_confirm = needs_confirm and not :cancelled where id = :id")
        .param("state", (cancelled ? OrderState.CANCELLED : o.state()).word()).param("closed", o.closed() ? clock.millis() : null, Types.BIGINT)
        .param("cancelled", cancelled).param("id", o.id()).update();
    if (cancelled && o.paidAt() == null) outbox.stopPayment(o.id());
  }

  private SavedOrder orderWith(String parcelId) {
    String orderId = OrderBook.orderOf(parcelId);
    return Optional.ofNullable(orderId).flatMap(book::lock).orElseThrow(() -> Problem.missing("That parcel"));
  }

  private static SavedParcel parcelOf(SavedOrder o, String artistId, String parcelId, int version) {
    SavedParcel p = o.parcels().stream().filter(x -> x.id().equals(parcelId) && (artistId == null || x.artistId().equals(artistId)))
        .findFirst().orElseThrow(() -> Problem.missing("That parcel"));
    if (p.version() != version) throw Problem.conflict("changed", "This parcel changed while you had it open. Open it again to see how it is now.");
    return p;
  }

  private static List<BasketLine> basket(SavedParcel p) { return p.lines().stream().map(l -> new BasketLine(l.sku(), l.qty())).toList(); }

  private static Problem wrongStep(String message) { return Problem.conflict("wrong_step", message); }

  private static final Map<ParcelState, String> SAID = Map.of(ParcelState.WAITING, "waiting for payment", ParcelState.NEW, "ready to pack", ParcelState.PACKED, "packed",
      ParcelState.SENT, "on its way", ParcelState.DELIVERED, "delivered", ParcelState.CANCELLED, "cancelled", ParcelState.RETURNED, "returned");
}
