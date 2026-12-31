package com.vinaykumarpatnaik.shops.search;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class ContractTest {
  static Stream<JsonNode> cases() { return Cases.ALL.get("cases").valueStream(); }

  @ParameterizedTest(name = "{index}")
  @MethodSource("cases")
  void givesTheExactAnswer(JsonNode expected) {
    JsonNode found = JsonMapper.shared().valueToTree(Cases.SEARCH.find(Cases.query(expected.get("query"))));
    for (String field : List.of("understood", "ignored", "total", "page", "pages", "results")) assertThat(found.get(field)).as("%s of %s", field, expected.get("query")).isEqualTo(expected.get(field));
  }

  /** Prints how well plain searches are understood. The first-run scores are in the file; this is the score today. */
  @Test
  void understandsPlainSearches() {
    for (JsonNode set : Cases.ALL.get("evaluation")) {
      List<String> missed = new ArrayList<>();
      int all = set.get("queries").size();
      for (JsonNode q : set.get("queries")) {
        Found f = Cases.SEARCH.find(Cases.text(q.get("text").asString()));
        var got = new HashSet<String>();
        f.understood().forEach(p -> got.add(p.type() + ":" + p.value()));
        if (!got.equals(Lexicon.set(q.get("understood"))) || !f.ignored().equals(Lexicon.strings(q.get("ignored")))) missed.add(q.get("text").asString() + " -> " + got + " " + f.ignored());
      }
      System.out.printf("search evaluation, %s set: %d of %d understood exactly (first run %d)%n", set.get("name").asString(), all - missed.size(), all, set.get("firstRun").asInt());
      assertThat(missed).as(set.get("name").asString()).hasSizeLessThanOrEqualTo(all / 20);
    }
  }
}
