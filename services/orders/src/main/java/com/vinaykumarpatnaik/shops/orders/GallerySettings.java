package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.orders.Shapes.Settings;
import java.time.Clock;
import org.springframework.stereotype.Component;

/** The gallery's settings, asked for once a minute. While the gallery is away the last good copy stays in use. */
@Component
class GallerySettings {
  private static final long FRESH = 60_000;

  private record Copy(Settings settings, long readAt) {}

  private final Gallery gallery;
  private final Clock clock;
  private volatile Copy last;

  GallerySettings(Gallery gallery, Clock clock) { this.gallery = gallery; this.clock = clock; }

  Settings now() {
    Copy copy = last;
    long now = clock.millis();
    if (copy != null && now >= copy.readAt() && now - copy.readAt() < FRESH) return copy.settings();
    try {
      Settings fresh = gallery.settings();
      last = new Copy(fresh, now);
      return fresh;
    } catch (Gallery.Away e) {
      if (copy == null) throw e;
      // Asked again in ten seconds, so an outage doesn't slow every request down.
      last = new Copy(copy.settings(), now - FRESH + 10_000);
      return copy.settings();
    }
  }
}
