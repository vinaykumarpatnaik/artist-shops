package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.orders.Shapes.BasketLine;
import com.vinaykumarpatnaik.shops.orders.Shapes.DeliveryWay;
import com.vinaykumarpatnaik.shops.orders.Shapes.OrderRequest;
import com.vinaykumarpatnaik.shops.orders.Shapes.OrderState;
import com.vinaykumarpatnaik.shops.orders.Shapes.Quote;
import com.vinaykumarpatnaik.shops.orders.Shapes.QuoteProblem;
import com.vinaykumarpatnaik.shops.orders.Shapes.QuoteRequest;
import com.vinaykumarpatnaik.shops.orders.Shapes.Settings;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Takes a basket to a paid order. The steps, each safe to stop after:
 * claim the checkout key, let the gallery hold the pieces, save the order as waiting, ask for the payment, write down the answer.
 * No step holds a database transaction open while someone else is asked.
 */
@Component
class Checkout {
  /** Far longer than every step together can take. After this, a checkout without an answer is taken to be broken off. */
  static final Duration BROKEN_OFF = Duration.ofSeconds(60);
  private static final Duration PATIENCE = Duration.ofSeconds(10);

  private final GallerySettings settings;
  private final Gallery gallery;
  private final OrderKeys keys;
  private final OrderDesk desk;
  private final OrderBook book;
  private final Payments payments;
  private final JsonMapper json;
  private final Clock clock;

  Checkout(GallerySettings settings, Gallery gallery, OrderKeys keys, OrderDesk desk, OrderBook book, Payments payments, JsonMapper json, Clock clock) {
    this.settings = settings; this.gallery = gallery; this.keys = keys; this.desk = desk;
    this.book = book; this.payments = payments; this.json = json; this.clock = clock;
  }

  Quote quote(QuoteRequest r) {
    Settings s = settings.now();
    return quote(Checks.lines(r.lines()), Checks.way(r.delivery(), s), s);
  }

  private Quote quote(List<BasketLine> lines, DeliveryWay way, Settings s) {
    return Pricing.quote(lines, bySku(gallery.prices(lines.stream().map(BasketLine::sku).toList())), way, s);
  }

  /** The same key with the same content gives the same order, however often and however quickly it is sent. */
  SavedOrder place(OrderRequest given) {
    Settings s = settings.now();
    OrderRequest r = Checks.order(given, s);
    String mark = keys.mark(json.writeValueAsString(r));
    long giveUp = System.nanoTime() + PATIENCE.toNanos();
    while (true) {
      String id = keys.newNumber();
      if (desk.claim(r.key(), id, mark)) return fresh(id, r, s);
      OrderDesk.Started first = desk.started(r.key()).orElse(null);
      if (first == null) continue; // it was given up a moment ago, so the key is free again
      if (!mark.equals(first.mark())) throw Problem.conflict("key_used", "This checkout was already used for another order. Open your basket and check out again.");
      if (first.done()) return book.find(first.orderId()).orElseThrow();
      if (first.startedAt() <= clock.millis() - BROKEN_OFF.toMillis()) {
        if (!desk.takeOver(r.key(), first)) continue;
        SavedOrder saved = book.find(first.orderId()).orElse(null);
        if (saved != null) return pay(saved);
        desk.abandon(first.orderId());
        continue;
      }
      if (System.nanoTime() > giveUp) throw Problem.conflict("still_working", "Your order is still being placed. Try again in a minute, you will not be charged twice.");
      pause();
    }
  }

  private SavedOrder fresh(String id, OrderRequest r, Settings s) {
    boolean saved = false;
    try {
      DeliveryWay way = Checks.way(r.delivery(), s);
      // The gallery doesn't know the limits on one order, so these are checked before anything is held.
      if (r.lines().size() > s.maxLines() || r.lines().stream().anyMatch(l -> l.qty() > s.maxEach())) throw changed(quote(r.lines(), way, s));
      Gallery.Hold hold = gallery.hold(id, r.lines());
      if (!hold.problems().isEmpty()) throw changed(withProblems(quote(r.lines(), way, s), hold.problems()));
      Quote quote = Pricing.quote(r.lines(), held(hold.lines()), way, s);
      if (!quote.problems().isEmpty() || quote.total() != r.total()) throw changed(quote);
      saved = desk.save(id, r, quote, way);
      if (!saved) throw new Problem(503, "too_slow", "This took too long, so nothing was ordered or charged. Try again.", Map.of());
    } catch (Gallery.Away e) {
      throw new Gallery.Away("We can't reach the gallery right now, so nothing was ordered or charged. Try again in a minute.");
    } finally {
      if (!saved) desk.abandon(id); // also when no answer came, because the hold may still have been made
    }
    return pay(book.find(id).orElseThrow());
  }

  private SavedOrder pay(SavedOrder o) {
    if (o.state() == OrderState.WAITING && !o.needsConfirm() && clock.millis() < o.expiresAt()) {
      Payments.Answer answer;
      try {
        answer = payments.start(o.id(), o.total(), o.currency(), o.pay());
      } catch (RuntimeException e) {
        // Whether it was paid is not known. The same checkout can ask again, and if it never does the order expires.
        desk.letGo(o.id());
        throw e;
      }
      if (answer == Payments.Answer.DECLINED) {
        desk.discard(o.id());
        throw new Problem(402, "declined", "The payment was declined and nothing was charged. Choose another way to pay and try again.", Map.of());
      }
      desk.settle(o.id(), answer);
    } else {
      desk.finished(o.id());
    }
    return book.find(o.id()).orElseThrow();
  }

  /** The buyer's yes or no to a payment that asked for one. */
  SavedOrder confirm(String id, boolean accept) {
    SavedOrder o = book.find(id).orElseThrow(() -> Problem.missing("That order"));
    if (o.state() == OrderState.WAITING && o.expiresAt() <= clock.millis()) {
      desk.expire(id);
      o = book.find(id).orElseThrow();
    }
    if (accept && o.state() == OrderState.PAID) return o;
    if (o.state() != OrderState.WAITING || !o.needsConfirm()) {
      throw Problem.conflict("wrong_step", o.state() == OrderState.CANCELLED ? "This order is cancelled, so it can't be paid anymore."
          : "This order isn't waiting for your answer.");
    }
    desk.settle(id, payments.confirm(id, accept));
    return book.find(id).orElseThrow();
  }

  private static Problem changed(Quote quote) {
    return new Problem(409, "changed", "Something in your basket changed. Check it and order again.", Map.of("quote", quote));
  }

  /** The gallery's word counts, even when the pieces came back between its answer and the new prices. */
  private static Quote withProblems(Quote q, List<QuoteProblem> found) {
    List<QuoteProblem> all = new ArrayList<>(q.problems());
    for (QuoteProblem p : found) if (all.stream().noneMatch(x -> x.sku().equals(p.sku()))) all.add(p);
    return new Quote(q.parcels(), q.count(), q.goods(), q.delivery(), q.tax(), q.total(), q.currency(), all);
  }

  private static Map<String, Pricing.Item> bySku(List<Pricing.Item> items) {
    Map<String, Pricing.Item> all = new LinkedHashMap<>();
    items.forEach(i -> all.put(i.sku(), i));
    return all;
  }

  /** What is held is ours whatever is left on the shelf. */
  private static Map<String, Pricing.Item> held(List<Pricing.Item> items) {
    return bySku(items.stream().map(i -> new Pricing.Item(i.sku(), i.workId(), i.title(), i.label(), i.image(), i.artistId(), i.artistName(), i.price(), Integer.MAX_VALUE)).toList());
  }

  private static void pause() {
    try {
      Thread.sleep(50);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new Gallery.Away("The shop is restarting. Try again in a minute.");
    }
  }
}
