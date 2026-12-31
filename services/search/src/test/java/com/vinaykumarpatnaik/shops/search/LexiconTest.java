package com.vinaykumarpatnaik.shops.search;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class LexiconTest {
  private final JsonNode all = read();
  private final Map<String, String> seen = new HashMap<>();

  private static JsonNode read() {
    try (var in = LexiconTest.class.getResourceAsStream("lexicon.json")) { return JsonMapper.shared().readTree(in); }
    catch (IOException e) { throw new IllegalStateException(e); }
  }

  @Test
  void givesEveryPhraseOneMeaning() {
    for (String list : List.of("feelings", "colors", "kinds", "techniques", "sizes", "shapes", "wider")) Lexicon.each(all.get(list), (key, v) -> once(v.get("words"), list + " " + key));
    Lexicon.each(all.get("subjects"), (key, v) -> once(v, "subject " + key));
    for (JsonNode place : all.get("places")) once(place.get("words"), place.get("say").asString());
    once(all.get("money").get("cheap").get("words"), "cheap");
    once(all.get("negations"), "negation");
    once(all.get("fillers"), "filler");
  }

  private void once(JsonNode words, String meaning) {
    for (JsonNode w : words) {
      String phrase = w.asString(), other = seen.put(phrase, meaning);
      assertThat(other).as("%s means %s and", phrase, meaning).isIn(null, meaning);
      assertThat(String.join(" ", Words.split(phrase).stream().map(Words.Token::word).toList())).as("folded as search reads it").isEqualTo(phrase);
    }
  }

  @Test
  void pointsOnlyAtThingsThatExist() {
    Lexicon lex = Lexicon.IT;
    assertThat(lex.feelings).containsOnlyKeys("calm", "cozy", "playful", "bold", "dreamy", "moody", "fresh", "hopeful");
    assertThat(lex.colors).containsOnlyKeys("black", "white", "gray", "blue", "green", "yellow", "orange", "red", "pink", "brown");
    assertThat(lex.kinds).containsOnlyKeys("painting", "drawing", "print", "textile", "papercut");
    assertThat(lex.sizes).containsOnlyKeys("small", "medium", "large");
    assertThat(lex.places).allSatisfy(p -> assertThat(lex.feelings).containsKey(p.feeling()));
    assertThat(lex.techniques.values()).allSatisfy(k -> assertThat(lex.kinds).containsKey(k));
    lex.wider.values().forEach(holds -> holds.forEach(h -> assertThat(all.get("subjects").has(h) || lex.wider.containsKey(h)).as(h).isTrue()));
  }

  @Test
  void foldsAndStems() {
    assertThat(Words.fold("Mother’s")).isEqualTo("mother");
    assertThat(Words.fold("Don't")).isEqualTo("dont");
    assertThat(Words.fold("CAFÉ")).isEqualTo("cafe");
    assertThat(List.of("waves", "berries", "foxes", "glass", "iris", "gas", "bus").stream().map(Words::stem)).containsExactly("wave", "berry", "fox", "glass", "iris", "gas", "bus");
    assertThat(Words.slips("clam", "calm", 1)).isEqualTo(1);
    assertThat(Words.slips("calm", "bold", 1)).isEqualTo(9);
  }
}
