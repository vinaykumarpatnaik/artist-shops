package com.vinaykumarpatnaik.shops.search;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class ListingHelpTest {
  private static Map<String, Object> work(String words) { return ListingHelp.draft(words).work(); }
  private static List<String> missing(String words) { return ListingHelp.draft(words).missing().stream().map(ListingHelp.Question::field).toList(); }

  @SuppressWarnings("unchecked")
  private static List<Map<String, Object>> choices(String words) { return (List<Map<String, Object>>) work(words).getOrDefault("choices", List.of()); }

  @Test
  void readsAWholeStory() {
    String words = "I painted this one slow morning by the harbor. It's called Slow Tide, watercolor on cotton paper, 30 by 20 cm, 2024. The original is $140. Also an edition of 25 prints at $60, 11x14 inches.";
    var draft = ListingHelp.draft(words);
    assertThat(draft.work()).containsEntry("title", "Slow Tide").containsEntry("kind", "painting").containsEntry("medium", "Watercolor on cotton paper").containsEntry("year", 2024)
        .containsEntry("width", 300).containsEntry("height", 200).containsEntry("feelings", List.of("calm")).containsEntry("subjects", List.of("harbor", "tide")).containsEntry("words", words).doesNotContainKey("colors");
    assertThat(choices(words)).hasSize(2);
    assertThat(choices(words).get(0)).containsEntry("label", "Original").containsEntry("price", 14000L).containsEntry("stock", 1).containsEntry("edition", null);
    assertThat(choices(words).get(1)).containsEntry("label", "Print, 11 by 14 in").containsEntry("width", 279).containsEntry("height", 356).containsEntry("price", 6000L).containsEntry("stock", 25).containsEntry("edition", 25);
    assertThat(draft.missing()).extracting(ListingHelp.Question::field).containsExactly("alt");
    assertThat(draft.from()).containsEntry("choices.1", "edition of 25 prints at $60, 11x14 inches").containsEntry("feelings.calm", "slow").containsEntry("width", "30 by 20 cm");
    assertThat(draft.from().values()).allSatisfy(phrase -> assertThat(words).contains(phrase));
  }

  @Test
  void asksForWhatWasNotSaid() {
    assertThat(work("")).isEmpty();
    assertThat(work(null)).isEmpty();
    assertThat(missing("")).containsExactly("title", "kind", "width", "choices", "alt");
    assertThat(missing("A painting of my cat")).containsExactly("title", "width", "choices", "alt");
    assertThat(ListingHelp.draft("Oil on linen, 30 by 40, $90").missing()).extracting(ListingHelp.Question::question).contains("You gave no unit. Is the size 30 by 40 in?");
  }

  @ParameterizedTest
  @CsvSource(delimiter = '|', textBlock = """
      It's called Slow Tide and I love it | Slow Tide
      “First Light”, oil on linen | First Light
      This painting is called The Blue Door and it is new | The Blue Door
      Called 'Mother's Kitchen'. Gouache. | Mother's Kitchen
      Title: Night Garden | Night Garden
      I called it Bread, Again | Bread
      it's called sunday morning, screenprint | sunday morning
      """)
  void takesTheTitleTheyGave(String words, String title) { assertThat(work(words)).containsEntry("title", title); }

  @ParameterizedTest
  @ValueSource(strings = {"My dog is called Biscuit", "a technique called Sashiko", "My daughter said \"It looks like rain\"", "24\" x 36\" oil on canvas", "people call me stubborn"})
  void neverMakesUpATitle(String words) { assertThat(work(words)).doesNotContainKey("title"); }

  @ParameterizedTest
  @CsvSource(delimiter = '|', textBlock = """
      40 cm wide and 60 cm tall | 400 | 600
      24" x 36" | 610 | 914
      12 inches square | 305 | 305
      210 x 297 mm | 210 | 297
      A4 | 210 | 297
      30 by 40 | 762 | 1016
      8½ x 11 in | 216 | 279
      50 x 70 x 3 cm | 500 | 700
      """)
  void readsSizes(String size, int width, int height) { assertThat(work("A drawing, " + size + ".")).containsEntry("width", width).containsEntry("height", height); }

  @ParameterizedTest
  @ValueSource(strings = {"The frame cost me $40", "I paid $30 for the linen", "$15 shipping", "around $300", "from $30", "between $50 and $90", "$0"})
  void neverTakesOtherMoneyForThePrice(String words) { assertThat(work("A painting. " + words)).doesNotContainKey("choices"); }

  @Test
  void keepsPrintsAndOriginalApart() {
    var two = choices("A painting. Prints 8x10 for $30 and 11x14 for $50. The original is sold.");
    assertThat(two).extracting(c -> c.get("price")).containsExactly(3000L, 5000L);
    assertThat(two).allSatisfy(c -> assertThat(c).doesNotContainKey("stock").containsEntry("edition", null));
    assertThat(choices("$300 for the original, $45 prints")).extracting(c -> c.get("label")).containsExactly("Original", "Print");
    assertThat(work("$300 for the original, $45 prints")).doesNotContainKey("kind");
    assertThat(choices("Linocut, edition of 25, 8 left, $60").getFirst()).containsEntry("edition", 25).containsEntry("stock", 8);
  }

  @Test
  void leavesOutWhatTheyDenied() {
    assertThat(work("Never calm, always loud. No blue in it.")).containsEntry("feelings", List.of("bold")).doesNotContainKey("colors");
    assertThat(work("I have been painting for 20 years. The sun rose. Inspired by a photo from 1998.")).doesNotContainKeys("kind", "year", "colors").containsEntry("subjects", List.of("sun"));
  }

  @Test
  void onlyTidiesTheirWords() {
    assertThat(work("  my   first\t\tpiece \r\n\r\n\r\n\r\n made in a hurry , ok?  ")).containsEntry("words", "My first piece\n\nmade in a hurry , ok?");
  }

  @Test
  void staysQuickWithHostileText() {
    String[] parts = {"a", "'", "\"", "a'", "1,111", "called ", "ink and ", "$1 ", "11x14 ", "edition of 25 ", "\n", " ", "(", "“", "no red, ", "24 x ", "\uD83C", "🎨", "print original ", "slow. ", "called \"A", "é́"};
    ListingHelp.draft("warm up, calm drawing, 11x14, $40");
    long worst = 0;
    for (String part : parts) {
      long start = System.nanoTime();
      var draft = Assertions.assertTimeoutPreemptively(Duration.ofSeconds(2), () -> ListingHelp.draft(part.repeat(200_000 / part.length())));
      worst = Math.max(worst, (System.nanoTime() - start) / 1_000_000);
      assertThat(((String) draft.work().getOrDefault("words", "")).length()).isLessThanOrEqualTo(ListingHelp.MOST_TEXT);
    }
    System.out.printf("listing help, hostile text: slowest %d ms%n", worst);
  }
}
