package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.orders.Shapes.Can;
import com.vinaykumarpatnaik.shops.orders.Shapes.Customer;
import com.vinaykumarpatnaik.shops.orders.Shapes.Line;
import com.vinaykumarpatnaik.shops.orders.Shapes.Order;
import com.vinaykumarpatnaik.shops.orders.Shapes.OrderState;
import com.vinaykumarpatnaik.shops.orders.Shapes.Parcel;
import com.vinaykumarpatnaik.shops.orders.Shapes.ParcelEvent;
import com.vinaykumarpatnaik.shops.orders.Shapes.ParcelState;
import com.vinaykumarpatnaik.shops.orders.Shapes.Pay;
import com.vinaykumarpatnaik.shops.orders.Shapes.ShipTo;
import com.vinaykumarpatnaik.shops.orders.Shapes.Step;
import com.vinaykumarpatnaik.shops.orders.Shapes.StudioParcel;
import java.util.ArrayList;
import java.util.List;

/** An order as it is stored, and the two ways it is shown: to the buyer and the owner, and to one artist. */
record SavedOrder(String id, OrderState state, long placedAt, long expiresAt, Long paidAt, boolean needsConfirm, Pay pay, Customer customer,
    boolean forgotten, String deliveryId, String deliveryName, String currency, List<SavedParcel> parcels) {

  record SavedParcel(String id, String orderId, String artistId, String artistName, ParcelState state, int version, long placedAt,
      long goods, long delivery, long tax, long total, long fee, long refunded, String tracking, List<Line> lines, List<ParcelEvent> events) {
    long left() { return total - refunded; }

    /** What the artist gets for it. */
    long earns() { return Math.max(0, goods + delivery - fee - refunded); }
  }

  long total() { return Pricing.sum(parcels, SavedParcel::total); }

  /** Parcels an artist has already cancelled don't stand in the way of cancelling the rest. */
  boolean canCancel() {
    return state != OrderState.CANCELLED
        && parcels.stream().allMatch(p -> p.state() == ParcelState.WAITING || p.state() == ParcelState.NEW || p.state() == ParcelState.CANCELLED);
  }

  boolean closed() { return parcels.stream().allMatch(p -> p.state().closed()); }

  Order forBuyer(long now) {
    List<Can> can = new ArrayList<>();
    if (state == OrderState.WAITING && needsConfirm && now < expiresAt) can.add(Can.CONFIRM);
    if (canCancel()) can.add(Can.CANCEL);
    if (closed() && !forgotten) can.add(Can.FORGET);
    // The steps of a parcel belong to its artist, so nobody else is offered any.
    List<Parcel> shown = parcels.stream().map(p -> new Parcel(p.id(), id, p.artistId(), p.artistName(), p.state(), p.version(), p.placedAt(), p.lines(),
        p.goods(), p.delivery(), p.tax(), p.total(), p.refunded(), p.tracking(), p.events(), List.of())).toList();
    return new Order(id, state, placedAt, customer, forgotten, deliveryId, deliveryName, Pricing.sum(parcels, SavedParcel::goods),
        Pricing.sum(parcels, SavedParcel::delivery), Pricing.sum(parcels, SavedParcel::tax), total(), Pricing.sum(parcels, SavedParcel::refunded),
        currency, state == OrderState.WAITING && needsConfirm, shown, can);
  }

  StudioParcel forArtist(SavedParcel p) {
    return new StudioParcel(p.id(), id, p.artistId(), p.artistName(), p.state(), p.version(), p.placedAt(), p.lines(), p.goods(), p.delivery(), p.tax(),
        p.total(), p.refunded(), p.tracking(), p.events(), Step.from(p.state()), p.fee(), p.earns(),
        new ShipTo(customer.name(), customer.note(), customer.address()), deliveryName, forgotten);
  }
}
