package com.vinaykumarpatnaik.shops.gallery;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.common.Text;
import com.vinaykumarpatnaik.shops.search.Query;

/** What anyone can see: live works of active artists, and nothing else. */
@RestController
class ShopController {
  private static final Set<String> SORTS = Set.of("best", "new", "price-up", "price-down");

  record ListedArtist(@JsonUnwrapped Artist artist, int live, List<String> images) {}

  record ArtistPage(Artist artist, List<Work> works) {}

  record WorkPage(Work work, Artist artist, List<Work> more, List<Work> alike) {}

  private final GallerySettings settings;
  private final Catalog catalog;
  private final WorkStore works;
  private final ArtistStore artists;
  private final Pictures pictures;

  ShopController(GallerySettings settings, Catalog catalog, WorkStore works, ArtistStore artists, Pictures pictures) {
    this.settings = settings;
    this.catalog = catalog;
    this.works = works;
    this.artists = artists;
    this.pictures = pictures;
  }

  @GetMapping("/api/settings")
  GallerySettings settings() { return settings; }

  /** Everything arrives as text, so an address someone shortened or mistyped still shows art instead of an error. */
  @GetMapping("/api/works")
  Catalog.Found works(@RequestParam(defaultValue = "") String q, @RequestParam(defaultValue = "") List<String> feeling, @RequestParam(defaultValue = "") String size,
      @RequestParam(defaultValue = "") String max, @RequestParam(defaultValue = "") String kind, @RequestParam(defaultValue = "") String color,
      @RequestParam(defaultValue = "") String artist, @RequestParam(defaultValue = "") String available, @RequestParam(defaultValue = "") String sort,
      @RequestParam(defaultValue = "") String page) {
    Long asked = number(page);
    return catalog.find(new Query(Text.line(q, 200), feeling.stream().filter(Work.FEELINGS::contains).distinct().toList(), known(size, Work.SIZES), number(max),
        known(kind, Work.KINDS), known(color, Work.COLORS), catalog.hasArtist(artist) ? artist : null, available.equals("1"),
        SORTS.contains(sort) ? sort : "best", asked == null ? 1 : Math.clamp(asked, 1, 100_000)));
  }

  @GetMapping("/api/works/{id}")
  WorkPage work(@PathVariable String id) {
    if (!Text.isSlug(id)) throw Problem.missing("This work");
    Work work = works.findLive(id).orElseThrow(() -> Problem.missing("This work"));
    List<Work> more = works.live(work.artistId()).stream().filter(w -> !w.id().equals(id)).limit(4).toList();
    return new WorkPage(work, artist(work.artistId()), more, catalog.alike(id, more.stream().map(Work::id).collect(Collectors.toSet()), 4));
  }

  @GetMapping("/api/artists")
  Map<String, List<ListedArtist>> artists() {
    Map<String, List<Work>> live = catalog.byArtist();
    return Map.of("artists", artists.active().stream().map(a -> {
      List<Work> own = live.getOrDefault(a.id(), List.of());
      return new ListedArtist(a, own.size(), own.stream().limit(3).map(Work::image).toList());
    }).toList());
  }

  @GetMapping("/api/artists/{id}")
  ArtistPage artistPage(@PathVariable String id) {
    Artist artist = artist(id);
    return new ArtistPage(artist, works.live(id));
  }

  @GetMapping("/pictures/{name}.jpg")
  ResponseEntity<byte[]> picture(@PathVariable String name) {
    byte[] data = pictures.find(name).orElseThrow(() -> Problem.missing("This picture"));
    // The name comes from what is in the picture, so it never changes. Spring Security adds nosniff.
    return ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG).cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable()).body(data);
  }

  private Artist artist(String id) {
    if (!Text.isSlug(id)) throw Problem.missing("This artist");
    return artists.find(id).filter(Artist::active).orElseThrow(() -> Problem.missing("This artist"));
  }

  private static String known(String value, Set<String> allowed) { return allowed.contains(value) ? value : null; }

  private static Long number(String value) {
    try {
      long n = Long.parseLong(value);
      return n < 0 ? null : n;
    } catch (NumberFormatException e) {
      return null;
    }
  }
}
