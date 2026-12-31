package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.orders.Shapes.Day;
import com.vinaykumarpatnaik.shops.orders.Shapes.OfficeSales;
import com.vinaykumarpatnaik.shops.orders.Shapes.StudioSales;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Sales figures for the last 30 days, today included. A day starts and ends in the gallery's own time zone.
 * Cancelled and returned parcels count nowhere, and money given back is taken off the day of the sale.
 */
@Component
class Sales {
  private static final int DAYS = 30;
  static final Duration LATE = Duration.ofDays(3);
  private static final int MOST_LATE = 50;

  /** @param made what was sold less refunds, for the owner; what the artist earns, for an artist */
  private record DayRow(LocalDate day, int orders, long made, long fees) {}

  private final JdbcClient db;
  private final OrderBook book;
  private final GallerySettings settings;
  private final Clock clock;

  Sales(JdbcClient db, OrderBook book, GallerySettings settings, Clock clock) {
    this.db = db; this.book = book; this.settings = settings; this.clock = clock;
  }

  StudioSales studio(String artistId) {
    LocalDate today = today();
    Map<LocalDate, DayRow> rows = rows("greatest(0, p.goods + p.delivery - p.fee - p.refunded)", artistId, today);
    return new StudioSales(toSend(artistId), sum(rows, DayRow::made), (int) sum(rows, r -> (long) r.orders()), days(rows, today));
  }

  OfficeSales office() {
    LocalDate today = today();
    Map<LocalDate, DayRow> rows = rows("p.total - p.refunded", "", today);
    List<String> late = db.sql("""
        select p.id from parcels p join orders o on o.id = p.order_id where p.state in ('new', 'packed') and o.paid_at < :before
        order by o.paid_at, p.id limit :most""").param("before", clock.millis() - LATE.toMillis()).param("most", MOST_LATE).query(String.class).list();
    return new OfficeSales(rows.containsKey(today) ? rows.get(today).made() : 0, sum(rows, DayRow::made), sum(rows, DayRow::fees),
        (int) sum(rows, r -> (long) r.orders()), toSend(""), book.studioParcels(late), days(rows, today));
  }

  private int toSend(String artistId) {
    return db.sql("select count(*) from parcels where state in ('new', 'packed') and (:artist = '' or artist_id = :artist)")
        .param("artist", artistId).query(Integer.class).single();
  }

  /** @param made one of the two fixed expressions above, never anything a person typed */
  private Map<LocalDate, DayRow> rows(String made, String artistId, LocalDate today) {
    ZoneId zone = zone();
    return db.sql("""
        select (to_timestamp(p.placed_at / 1000.0) at time zone :zone)::date as day, count(distinct p.order_id) as orders, sum(%s) as made, sum(p.fee) as fees
        from parcels p join orders o on o.id = p.order_id
        where o.paid_at is not null and p.state not in ('cancelled', 'returned') and p.placed_at >= :from and (:artist = '' or p.artist_id = :artist)
        group by 1""".formatted(made))
        .param("zone", zone.getId()).param("artist", artistId)
        .param("from", today.minusDays(DAYS - 1).atStartOfDay(zone).toInstant().toEpochMilli())
        .query((r, n) -> new DayRow(r.getObject("day", LocalDate.class), r.getInt("orders"), r.getLong("made"), r.getLong("fees")))
        .list().stream().collect(Collectors.toMap(DayRow::day, Function.identity()));
  }

  /** Every day is there, also the quiet ones, oldest first. */
  private static List<Day> days(Map<LocalDate, DayRow> rows, LocalDate today) {
    return today.minusDays(DAYS - 1).datesUntil(today.plusDays(1))
        .map(d -> rows.containsKey(d) ? new Day(d.toString(), rows.get(d).orders(), rows.get(d).made()) : new Day(d.toString(), 0, 0)).toList();
  }

  private static long sum(Map<LocalDate, DayRow> rows, Function<DayRow, Long> of) { return rows.values().stream().mapToLong(of::apply).sum(); }

  private ZoneId zone() { return ZoneId.of(settings.now().timeZone()); }

  private LocalDate today() { return LocalDate.ofInstant(clock.instant(), zone()); }
}
