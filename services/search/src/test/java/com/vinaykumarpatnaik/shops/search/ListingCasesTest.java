package com.vinaykumarpatnaik.shops.search;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Checks contract/listing-cases.json, which the TypeScript copy of listing help is tested with too. */
class ListingCasesTest {
  private static final JsonMapper JSON = JsonMapper.shared();

  static Stream<JsonNode> cases() throws IOException { return JSON.readTree(Files.readString(Path.of("../../contract/listing-cases.json"))).get("cases").valueStream(); }

  /** As text, so the order of the fields counts too. */
  @ParameterizedTest(name = "{index}")
  @MethodSource("cases")
  void makesTheExactDraft(JsonNode expected) {
    String words = expected.get("words").asString();
    assertThat(JSON.writeValueAsString(ListingHelp.draft(words))).as(words).isEqualTo(JSON.writeValueAsString(expected.get("draft")));
  }
}
