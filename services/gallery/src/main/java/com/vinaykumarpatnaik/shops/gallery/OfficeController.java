package com.vinaykumarpatnaik.shops.gallery;

import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.vinaykumarpatnaik.shops.common.SignedIn;

/** The owner's side: which artists there are and who signs in for them. What artists make stays theirs to change. */
@RestController
@RequestMapping("/api/office/artists")
class OfficeController {
  record OfficeArtist(@JsonUnwrapped Artist artist, List<String> people, int live) {}

  private final SignedIn signedIn;
  private final Artists artists;
  private final ArtistStore store;
  private final PersonStore people;
  private final Catalog catalog;

  OfficeController(SignedIn signedIn, Artists artists, ArtistStore store, PersonStore people, Catalog catalog) {
    this.signedIn = signedIn;
    this.artists = artists;
    this.store = store;
    this.people = people;
    this.catalog = catalog;
  }

  @GetMapping
  Map<String, List<OfficeArtist>> all() {
    signedIn.owner();
    Map<String, List<Work>> live = catalog.byArtist();
    return Map.of("artists", store.all().stream().map(a -> new OfficeArtist(a, people.emails(a.id()), live.getOrDefault(a.id(), List.of()).size())).toList());
  }

  @PostMapping
  @ResponseStatus(HttpStatus.CREATED)
  Artists.Answer add(@RequestBody Artists.GivenArtist given) {
    signedIn.owner();
    return new Artists.Answer(artists.add(given));
  }

  @PutMapping("/{id}")
  Artists.Answer change(@PathVariable String id, @RequestBody Artists.GivenArtist given) {
    signedIn.owner();
    return new Artists.Answer(artists.change(id, given));
  }
}
