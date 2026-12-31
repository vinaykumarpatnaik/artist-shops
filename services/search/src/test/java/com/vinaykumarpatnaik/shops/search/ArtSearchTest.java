package com.vinaykumarpatnaik.shops.search;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class ArtSearchTest {
  private static final Map<String, Item> BY_ID = Cases.ITEMS.stream().collect(Collectors.toMap(Item::id, Function.identity()));
  private static final String[] WORDS = ("calm cozy bold dreamy moody fresh hopeful quiet dark blue red green yellow sea boats flowers fox birds painting print drawing small large tall bedroom office gift no not or and , . "
      + "under over $80 100 $200 between around 24x36 30cm inches wide cheap Ines Tobin Slow Tide harbor kettle zebra clam pianting the for my with without dollars - x \" ' $ ½ é 🎨 less than").split(" ");

  private static List<String> ids(Found f) { return f.results().stream().map(Found.Hit::id).toList(); }

  @Test
  void answersTheSearchThePageWasDrawnFor() {
    Found f = Cases.SEARCH.find(Cases.text("something calm for a small bedroom under $80"));
    assertThat(f.results().getFirst().why()).isEqualTo("Calm, small, and under $80");
    assertThat(f.ignored()).isEmpty();
  }

  @Test
  void neverClaimsWhatIsNotSo() {
    Random random = new Random(7);
    Pattern quote = Pattern.compile("The artist wrote \"([^\"]*)\"$"), under = Pattern.compile("(?i)(under|up to) \\$([0-9,]+)");
    for (int n = 0; n < 4000; n++) {
      List<String> words = new ArrayList<>();
      for (int i = 0; i < 1 + random.nextInt(9); i++) words.add(WORDS[random.nextInt(WORDS.length)]);
      String text = String.join(" ", words);
      Found f = Cases.SEARCH.find(Cases.text(text));
      assertThat(f.total()).isEqualTo(f.results().size());
      f.understood().forEach(p -> assertThat(text).contains(p.from()));
      f.ignored().forEach(w -> assertThat(text).contains(w));
      for (Found.Hit hit : f.results()) {
        Item item = BY_ID.get(hit.id());
        String why = hit.why(), plain = why.split("The artist wrote")[0].toLowerCase();
        assertThat(why.isEmpty()).as("%s: %s", text, why).isEqualTo(f.understood().isEmpty());
        var q = quote.matcher(why);
        boolean quoted = q.find();
        if (quoted) { assertThat(item.words()).contains(q.group(1)); assertThat(q.group(1).split("\\s+")).hasSizeLessThanOrEqualTo(8); }
        for (String color : item.colors().isEmpty() ? List.<String>of() : List.of("blue", "red", "green", "yellow")) if (Pattern.compile("(?<!no )\\b" + color + "\\b(?! ladder)").matcher(plain.replaceAll("called \"[^\"]*\"", "")).find()) assertThat(item.colors()).as(why).contains(color);
        for (String feeling : Lexicon.IT.feelings.keySet()) if (Pattern.compile("(?<!not )\\b" + feeling + "\\b").matcher(plain).find()) assertThat(item.feelings().contains(feeling) || quoted).as("%s: %s", text, why).isTrue();
        var price = under.matcher(why);
        if (price.find()) assertThat(item.choices()).as(why).anyMatch(c -> c.stock() > 0 && c.price() <= Long.parseLong(price.group(2).replace(",", "")) * 100);
      }
    }
  }

  @Test
  void needsOneChoiceToFitEveryLimit() {
    // A large original and a small print: neither is a large work under $50.
    Item both = new Item("both", "a", "Ada Quillon", "Both", "painting", "Oil on linen", "", List.of("calm"), List.of(), List.of(), 1, List.of(new Item.Choice(900, 900, 90000, 1), new Item.Choice(200, 200, 3000, 5)));
    ArtSearch search = new ArtSearch(List.of(both));
    assertThat(search.find(Cases.text("large, under $50")).total()).isZero();
    assertThat(search.find(Cases.text("large")).total()).isEqualTo(1);
    assertThat(search.find(Cases.text("small under $50")).results().getFirst().why()).isEqualTo("Small and under $50");
  }

  @Test
  void keepsWhatWasUnderstoodWhenNothingFits() {
    Found f = Cases.SEARCH.find(Cases.text("calm under $1"));
    assertThat(f.total()).isZero();
    assertThat(f.pages()).isEqualTo(1);
    assertThat(f.understood()).extracting(Found.Part::label).containsExactly("Calm", "Under $1");
  }

  @Test
  void doesNotDependOnTheOrderOfTheWorks() {
    List<Item> mixed = new ArrayList<>(Cases.ITEMS);
    Collections.shuffle(mixed, new Random(3));
    ArtSearch other = new ArtSearch(mixed);
    for (var c : Cases.ALL.get("cases")) assertThat(other.find(Cases.query(c.get("query")))).isEqualTo(Cases.SEARCH.find(Cases.query(c.get("query"))));
    for (Item i : Cases.ITEMS) assertThat(other.alike(i.id(), 4)).isEqualTo(Cases.SEARCH.alike(i.id(), 4));
  }

  @Test
  void pagesThroughAllWorksOnce() {
    ArtSearch search = new ArtSearch(many(60));
    List<String> all = new ArrayList<>();
    for (int page = 1; page <= 3; page++) all.addAll(ids(search.find(new Query("", null, null, null, null, null, null, false, null, page))));
    assertThat(all).hasSize(60).doesNotHaveDuplicates();
    assertThat(search.find(new Query(null, null, null, null, null, null, null, false, null, Integer.MAX_VALUE)).page()).isEqualTo(3);
    assertThat(search.find(new Query(null, null, null, null, null, null, null, false, null, -4)).page()).isEqualTo(1);
  }

  @Test
  void findsWorksThatAreAlike() {
    assertThat(Cases.SEARCH.alike("slow-tide", 4)).doesNotContain("slow-tide").hasSize(4).startsWith("fjord-blanket");
    for (Item i : Cases.ITEMS) {
      List<String> close = Cases.SEARCH.alike(i.id(), 4);
      assertThat(close.stream().collect(Collectors.groupingBy(id -> BY_ID.get(id).artistId(), Collectors.counting())).values()).allMatch(n -> n <= 2);
    }
    assertThat(Cases.SEARCH.alike("nothing", 4)).isEmpty();
    assertThat(Cases.SEARCH.alike("slow-tide", 0)).isEmpty();
  }

  @Test
  void takesAnyTextCalmly() {
    ArtSearch empty = new ArtSearch(List.of());
    for (String text : List.of("\uD83C", "$", "x", "\"\"\"\"", "- - -", "0 x 0", "$99999999999999999999", "no no no no", "under under under", "((((((", "'".repeat(5000), "a'".repeat(5000), "1,111".repeat(2000), "🎨".repeat(300), "no red, ".repeat(900))) {
      assertThat(Cases.SEARCH.find(Cases.text(text))).isNotNull();
      assertThat(empty.find(Cases.text(text)).total()).isZero();
    }
  }

  @Test
  void isQuickWithFiveThousandWorks() {
    long start = System.nanoTime();
    ArtSearch search = new ArtSearch(many(5000));
    long built = (System.nanoTime() - start) / 1_000_000;
    List<String> texts = List.of("something calm for a small bedroom under $80", "bold red print for my office", "tall blue painting between $100 and $200", "clam blue ocaen paintng", "", "gift for a friend who loves the sea, around 50 dollars");
    for (int warm = 0; warm < 30; warm++) texts.forEach(t -> search.find(Cases.text(t)));
    List<Long> times = new ArrayList<>();
    for (int n = 0; n < 50; n++) for (String t : texts) { long s = System.nanoTime(); search.find(Cases.text(t)); times.add((System.nanoTime() - s) / 1000); }
    Collections.sort(times);
    long middle = times.get(times.size() / 2), slow = times.get(times.size() * 95 / 100);
    System.out.printf("search speed, 5000 works: built in %d ms, half of searches within %d microseconds, 95 of 100 within %d microseconds%n", built, middle, slow);
    assertThat(slow).isLessThan(200_000);
  }

  private static List<Item> many(int count) {
    List<Item> all = new ArrayList<>();
    Random random = new Random(5);
    for (int i = 0; i < count; i++) {
      Item a = Cases.ITEMS.get(random.nextInt(Cases.ITEMS.size())), b = Cases.ITEMS.get(random.nextInt(Cases.ITEMS.size()));
      all.add(new Item("work-" + i, b.artistId(), b.artistName(), a.title() + " " + i, a.kind(), a.medium(), a.words() + " " + b.words(), b.feelings(), a.colors(), a.subjects(), random.nextInt(1000), a.choices()));
    }
    return all;
  }
}
