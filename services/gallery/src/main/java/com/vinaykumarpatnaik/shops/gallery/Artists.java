package com.vinaykumarpatnaik.shops.gallery;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.vinaykumarpatnaik.shops.common.Person;
import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.common.Text;

/** Artists' pages, which they write themselves, and the few things the owner decides: who has a shop, and who may sign in to it. */
@Service
class Artists {
  private static final int MAX_PEOPLE = 5;

  record Answer(Artist artist) {}

  record GivenPage(String name, String place, String line, String story, Integer version) {}

  record GivenArtist(String name, String place, Boolean active, List<String> people, Integer version) {}

  private final ArtistStore store;
  private final PersonStore people;
  private final Catalog catalog;

  Artists(ArtistStore store, PersonStore people, Catalog catalog) {
    this.store = store;
    this.people = people;
    this.catalog = catalog;
  }

  Artist find(String id) {
    if (!Text.isSlug(id)) throw Problem.missing("This artist");
    return store.find(id).orElseThrow(() -> Problem.missing("This artist"));
  }

  @Transactional
  Artist changePage(String id, GivenPage g) {
    Artist now = lock(id, g.version());
    Check check = new Check();
    String name = name(check, g.name());
    String place = check.line("place", g.place(), 80);
    String line = check.line("line", g.line(), 160);
    String story = check.block("story", g.story(), 5000);
    check.done();
    return save(new Artist(id, name, place, line, story, now.active(), now.version() + 1));
  }

  @Transactional
  Artist add(GivenArtist g) {
    Check check = new Check();
    String name = name(check, g.name());
    String place = check.line("place", g.place(), 80);
    Set<String> emails = emails(check, g.people());
    check.done();
    String id = Ids.claim(Ids.slug(name, 40, "artist"), candidate -> store.add(new Artist(candidate, name, place, "", "", true, 1)));
    setPeople(id, name, emails);
    catalog.changed();
    return find(id);
  }

  @Transactional
  Artist change(String id, GivenArtist g) {
    Artist now = lock(id, g.version());
    Check check = new Check();
    String name = name(check, g.name());
    String place = check.line("place", g.place(), 80);
    check.need(g.active() != null, "active", "Choose whether this artist is open.");
    Set<String> emails = emails(check, g.people());
    check.done();
    setPeople(id, name, emails);
    return save(new Artist(id, name, place, now.line(), now.story(), g.active(), now.version() + 1));
  }

  private Artist lock(String id, Integer version) {
    if (!Text.isSlug(id)) throw Problem.missing("This artist");
    Artist now = store.lock(id).orElseThrow(() -> Problem.missing("This artist"));
    if (version == null || version != now.version()) throw StudioWorks.changed();
    return now;
  }

  private Artist save(Artist a) {
    store.save(a);
    catalog.changed();
    return a;
  }

  private void setPeople(String artistId, String artistName, Set<String> emails) {
    people.removeFromArtist(artistId, people.emails(artistId).stream().filter(e -> !emails.contains(e)).toList());
    for (String email : emails) {
      people.add(new Person(email, artistName, Person.Role.ARTIST, artistId));
      // An address opens one studio only, and never both a studio and the office.
      if (!people.find(email).map(p -> artistId.equals(p.artistId())).orElse(false)) {
        Check check = new Check();
        check.add("people", email + " already signs in somewhere else here. Use another address.");
        check.done();
      }
    }
  }

  private static String name(Check check, String given) {
    String name = check.line("name", given, 80);
    check.need(!name.isEmpty(), "name", "Give the artist's name.");
    return name;
  }

  private static Set<String> emails(Check check, List<String> given) {
    Set<String> emails = new LinkedHashSet<>();
    if (given == null) {
      check.add("people", "Say who may sign in, or send an empty list.");
      return emails;
    }
    for (String g : given) {
      String email = Text.line(g, 300).toLowerCase(Locale.ROOT);
      if (email.isEmpty()) continue;
      check.need(Text.isEmail(email), "people", "\u201c" + Text.line(email, 60) + "\u201d isn't an email address. Check it for typos.");
      emails.add(email);
    }
    check.need(emails.size() <= MAX_PEOPLE, "people", "Up to " + MAX_PEOPLE + " people can sign in for one artist.");
    return emails;
  }
}
