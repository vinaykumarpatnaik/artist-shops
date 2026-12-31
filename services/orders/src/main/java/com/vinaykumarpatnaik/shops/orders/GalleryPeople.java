package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.common.People;
import com.vinaykumarpatnaik.shops.common.Person;
import java.time.Clock;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

/** Asks the gallery who may sign in, and remembers it for half a minute. When the gallery can't say, nobody gets in. */
@Component
class GalleryPeople implements People {
  private static final long FRESH = 30_000;
  private static final int MOST = 1_000;

  private record Known(Optional<Person> person, long readAt) {
    /** A copy from the future means the server's clock was set back, so it doesn't count. */
    boolean freshAt(long now) { return now >= readAt && now - readAt < FRESH; }
  }

  private final Gallery gallery;
  private final Clock clock;
  private final Map<String, Known> known = new ConcurrentHashMap<>();

  GalleryPeople(Gallery gallery, Clock clock) { this.gallery = gallery; this.clock = clock; }

  @Override
  public Optional<Person> find(String email) {
    long now = clock.millis();
    Known k = known.get(email);
    if (k != null && k.freshAt(now)) return k.person();
    Optional<Person> person = gallery.person(email);
    if (known.size() >= MOST) known.clear();
    known.put(email, new Known(person, now));
    return person;
  }
}
