package com.vinaykumarpatnaik.shops.gallery;

import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import com.vinaykumarpatnaik.shops.common.SignedIn;
import com.vinaykumarpatnaik.shops.search.ListingHelp;

/** An artist's own side. Every answer starts from who signed in, so there is no artist id to get wrong. */
@RestController
class StudioController {
  record WorkAnswer(Work work) {}

  record StateChange(String state, Integer version) {}

  record StockChange(String sku, Integer change) {}

  record Words(String words) {}

  record Upload(String data) {}

  private final SignedIn signedIn;
  private final StudioWorks studio;
  private final WorkStore works;
  private final Pictures pictures;
  private final Artists artists;

  StudioController(SignedIn signedIn, StudioWorks studio, WorkStore works, Pictures pictures, Artists artists) {
    this.signedIn = signedIn;
    this.studio = studio;
    this.works = works;
    this.pictures = pictures;
    this.artists = artists;
  }

  @GetMapping({"/api/studio/me", "/api/office/me"})
  Me me() { return Me.of(signedIn.person()); }

  @GetMapping("/api/studio/works")
  Map<String, List<Work>> works() { return Map.of("works", works.own(artistId())); }

  @GetMapping("/api/studio/works/{id}")
  WorkAnswer work(@PathVariable String id) { return new WorkAnswer(studio.own(artistId(), id)); }

  @PostMapping("/api/studio/works")
  @ResponseStatus(HttpStatus.CREATED)
  WorkAnswer add(@RequestBody StudioWorks.Given given) { return new WorkAnswer(studio.add(artistId(), given)); }

  @PutMapping("/api/studio/works/{id}")
  WorkAnswer change(@PathVariable String id, @RequestBody StudioWorks.Given given) { return new WorkAnswer(studio.change(artistId(), id, given)); }

  @PostMapping("/api/studio/works/{id}/state")
  WorkAnswer state(@PathVariable String id, @RequestBody StateChange to) { return new WorkAnswer(studio.state(artistId(), id, to.state(), to.version())); }

  @PostMapping("/api/studio/stock")
  WorkAnswer stock(@RequestBody StockChange by) { return new WorkAnswer(studio.stock(artistId(), by.sku(), by.change())); }

  /** Suggests, and saves nothing. */
  @PostMapping("/api/studio/draft")
  ListingHelp.Draft draft(@RequestBody Words given) {
    artistId();
    Check check = new Check();
    String words = check.block("words", given.words(), 2000);
    check.need(!words.isEmpty(), "words", "Say a few words about the work.");
    check.done();
    return ListingHelp.draft(words);
  }

  @PostMapping("/api/studio/pictures")
  Pictures.Saved picture(@RequestBody Upload upload) { return pictures.add(artistId(), upload.data()); }

  @GetMapping("/api/studio/page")
  Artists.Answer page() { return new Artists.Answer(artists.find(artistId())); }

  @PutMapping("/api/studio/page")
  Artists.Answer page(@RequestBody Artists.GivenPage given) { return new Artists.Answer(artists.changePage(artistId(), given)); }

  private String artistId() { return signedIn.artist().artistId(); }
}
