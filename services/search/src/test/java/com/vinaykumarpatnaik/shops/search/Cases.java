package com.vinaykumarpatnaik.shops.search;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Reads contract/search-cases.json, which the TypeScript copy of the search is tested with too. */
final class Cases {
  static final JsonNode ALL = read();
  static final List<Item> ITEMS = ALL.get("items").valueStream().map(n -> JsonMapper.shared().treeToValue(n, Item.class)).toList();
  static final ArtSearch SEARCH = new ArtSearch(ITEMS);

  private Cases() {}

  private static JsonNode read() {
    try { return JsonMapper.shared().readTree(Files.readString(Path.of("../../contract/search-cases.json"))); }
    catch (IOException e) { throw new UncheckedIOException(e); }
  }

  static Query text(String text) { return new Query(text, List.of(), null, null, null, null, null, false, null, 1); }

  static Query query(JsonNode q) {
    return new Query(q.path("text").asString(""), Lexicon.strings(q.path("feelings")), string(q, "size"), q.has("max") ? q.get("max").asLong() : null, string(q, "kind"), string(q, "color"),
        string(q, "artistId"), q.path("available").asBoolean(false), string(q, "sort"), q.path("page").asInt(1));
  }

  private static String string(JsonNode q, String field) { return q.has(field) ? q.get(field).asString() : null; }
}
