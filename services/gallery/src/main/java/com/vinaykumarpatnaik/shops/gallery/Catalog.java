package com.vinaykumarpatnaik.shops.gallery;

import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.locks.ReentrantLock;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import com.vinaykumarpatnaik.shops.search.ArtSearch;
import com.vinaykumarpatnaik.shops.search.Item;
import com.vinaykumarpatnaik.shops.search.Query;

/**
 * The works on the wall, held in memory with a search over them. It is built again by the first reader after a change here,
 * and after 30 seconds in any case, to pick up changes made through another instance.
 */
@Component
class Catalog {
  private static final long MAX_AGE = Duration.ofSeconds(30).toMillis();

  /** The Found shape browsers get: search answers with ids, and they need whole works. */
  record Found(int total, int page, int pages, List<Result> results, List<com.vinaykumarpatnaik.shops.search.Found.Part> understood, List<String> ignored) {}

  record Result(Work work, String why) {}

  private record Snapshot(Map<String, Work> works, Set<String> artists, ArtSearch search, long change, long builtAt) {}

  private final WorkStore store;
  private final Clock clock;
  private final AtomicLong changes = new AtomicLong();
  private final ReentrantLock building = new ReentrantLock();
  private volatile Snapshot snapshot;

  Catalog(WorkStore store, Clock clock) {
    this.store = store;
    this.clock = clock;
  }

  /** Call after anything buyers can see has changed. Inside a transaction it counts once that is saved. */
  void changed() {
    if (!TransactionSynchronizationManager.isSynchronizationActive()) {
      changes.incrementAndGet();
      return;
    }
    TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
      @Override
      public void afterCommit() { changes.incrementAndGet(); }
    });
  }

  boolean hasArtist(String id) { return current().artists.contains(id); }

  Found find(Query query) {
    Snapshot now = current();
    var found = now.search.find(query);
    List<Result> results = found.results().stream().filter(h -> now.works.containsKey(h.id())).map(h -> new Result(now.works.get(h.id()), h.why())).toList();
    return new Found(found.total(), found.page(), found.pages(), results, found.understood(), found.ignored());
  }

  /** Works that feel like this one, without the ones already shown beside it. */
  List<Work> alike(String id, Set<String> shown, int count) {
    Snapshot now = current();
    if (!now.works.containsKey(id)) return List.of();
    return now.search.alike(id, count + shown.size() + 1).stream().filter(other -> !other.equals(id) && !shown.contains(other))
        .map(now.works::get).filter(Objects::nonNull).limit(count).toList();
  }

  /** Newest first. */
  Map<String, List<Work>> byArtist() {
    return current().works.values().stream().collect(Collectors.groupingBy(Work::artistId));
  }

  private Snapshot current() {
    Snapshot now = snapshot;
    if (fresh(now)) return now;
    building.lock();
    try {
      if (fresh(snapshot)) return snapshot;
      // Read before the works are, so a change made meanwhile leads to another build and is never missed.
      long change = changes.get();
      Map<String, Work> works = new LinkedHashMap<>();
      store.live().forEach(w -> works.put(w.id(), w));
      List<Item> items = new ArrayList<>(works.size());
      works.values().forEach(w -> items.add(item(w)));
      snapshot = new Snapshot(works, works.values().stream().map(Work::artistId).collect(Collectors.toSet()), new ArtSearch(items), change, clock.millis());
      return snapshot;
    } finally {
      building.unlock();
    }
  }

  private boolean fresh(Snapshot s) { return s != null && s.change == changes.get() && clock.millis() - s.builtAt < MAX_AGE; }

  private static Item item(Work w) {
    return new Item(w.id(), w.artistId(), w.artistName(), w.title(), w.kind(), w.medium(), w.words(), w.feelings(), w.colors(), w.subjects(), w.publishedAt(),
        w.choices().stream().map(c -> new Item.Choice(c.width(), c.height(), c.price(), c.stock())).toList());
  }
}
