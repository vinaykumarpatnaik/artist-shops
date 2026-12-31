package com.vinaykumarpatnaik.shops.orders;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.function.Function;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * A small gallery with real stock and holds, that can be told to fail at any point.
 * "Away" means the request never arrives. "Mute" means it is carried out, but the answer gets lost on the way back.
 */
class StubGallery {
  static final String KEY = "test-service-key-0123456789", ISSUER = "https://sign-in.example", AUDIENCE = "artist-shops";

  static final class Choice {
    String sku, title, artist, label = "Original";
    long price;
    int stock;
    boolean live = true;
  }

  static final class Held {
    final Map<String, Integer> lines = new LinkedHashMap<>();
    Map<String, Object> answer;
    String state = "held";
    boolean everKept;
  }

  final Map<String, Choice> choices = new ConcurrentHashMap<>();
  final Map<String, Held> holds = new ConcurrentHashMap<>();
  final Map<String, Map<String, Object>> people = new ConcurrentHashMap<>();
  final Map<String, Object> settings = new ConcurrentHashMap<>();
  final List<String> calls = new CopyOnWriteArrayList<>();
  /** Runs after a hold was made and before it is answered. */
  volatile Runnable afterHold = () -> {};
  volatile String away = "", mute = "";
  /** An order whose jobs the gallery does not accept. */
  volatile String refuse = "";

  private final JsonMapper json = JsonMapper.builder().build();
  private final HttpServer server;
  private final RSAKey key;

  StubGallery(int port) {
    try {
      key = new RSAKeyGenerator(2048).keyID("test").generate();
      server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    } catch (JOSEException e) {
      throw new IllegalStateException(e);
    }
    server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
    server.createContext("/", this::handle);
    server.start();
    reset();
  }

  /** Started by hand when the orders service should run without the real gallery. */
  public static void main(String[] args) throws Exception {
    StubGallery g = new StubGallery(args.length > 0 ? Integer.parseInt(args[0]) : 8081);
    g.sell("night-ferry", "Night ferry", "mira", 12_000, 1);
    g.sell("low-tide-print", "Low tide", "mira", 4_500, 10);
    g.sell("paper-owl", "Paper owl", "tomas", 6_000, 2);
    for (String email : g.people.keySet()) System.out.println(email + " " + g.token(email));
  }

  void reset() {
    choices.clear(); holds.clear(); people.clear(); calls.clear();
    away = ""; mute = ""; refuse = ""; afterHold = () -> {};
    settings.putAll(Map.of("name", "Test gallery", "demo", true, "currency", "USD", "locale", "en-US", "timeZone", "America/Los_Angeles", "countries", List.of("US", "CA"),
        "taxName", "Sales tax", "taxRate", 800));
    settings.put("maxLines", 20);
    settings.put("maxEach", 5);
    Map<String, Object> collect = new LinkedHashMap<>(Map.of("id", "collect", "name", "Collect from the artist", "note", "", "price", 0, "address", false));
    collect.put("freeFrom", null);
    settings.put("delivery", List.of(Map.of("id", "post", "name", "Tracked post", "note", "", "price", 900, "freeFrom", 15_000, "address", true), collect));
    person("mira@example.com", "Mira", "ARTIST", "mira");
    person("tomas@example.com", "Tomas", "ARTIST", "tomas");
    person("owner@example.com", "Owner", "OWNER", null);
  }

  String url() { return "http://127.0.0.1:" + server.getAddress().getPort(); }

  void person(String email, String name, String role, String artist) {
    Map<String, Object> p = new LinkedHashMap<>(Map.of("email", email, "name", name, "role", role));
    p.put("artistId", artist);
    people.put(email, p);
  }

  void sell(String sku, String title, String artist, long price, int stock) {
    Choice c = new Choice();
    c.sku = sku; c.title = title; c.artist = artist; c.price = price; c.stock = stock;
    choices.put(sku, c);
  }

  int stock(String sku) { synchronized (this) { return choices.get(sku).stock; } }

  String token(String email) { return token(email, ISSUER, AUDIENCE, 3600); }

  String token(String email, String issuer, String audience, long seconds) {
    try {
      SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID("test").build(), new JWTClaimsSet.Builder().issuer(issuer).audience(audience)
          .claim("email", email).issueTime(new Date()).expirationTime(Date.from(Instant.now().plusSeconds(seconds))).build());
      jwt.sign(new RSASSASigner(key));
      return jwt.serialize();
    } catch (JOSEException e) {
      throw new IllegalStateException(e);
    }
  }

  /** What a gallery does on its own after 45 minutes. */
  synchronized void expireHolds() { holds.values().stream().filter(h -> h.state.equals("held")).forEach(h -> giveBack(h, null)); }

  private void handle(HttpExchange x) throws IOException {
    String path = x.getRequestURI().getPath();
    String what = path.startsWith("/internal/holds/") ? path.substring(path.lastIndexOf('/') + 1) : path.equals("/internal/holds") ? "hold" : path.substring(path.lastIndexOf('/') + 1);
    byte[] body = x.getRequestBody().readAllBytes();
    if (path.equals("/internal/jwks")) { answer(x, 200, new JWKSet(key.toPublicJWK()).toJSONObject()); return; }
    calls.add(what);
    if (!refuse.isEmpty() && path.contains(refuse)) { answer(x, 422, Map.of("code", "check_request")); return; }
    // Closing without an answer looks like a server that fell over.
    if (is(away, what)) { x.close(); return; }
    if (!KEY.equals(x.getRequestHeaders().getFirst("X-Service-Key"))) { answer(x, 403, Map.of()); return; }
    try {
      Object[] a = route(path, body.length == 0 ? null : json.readTree(body));
      if (what.equals("hold")) afterHold.run();
      if (is(mute, what)) { x.close(); return; }
      answer(x, (int) a[0], a[1]);
    } catch (RuntimeException e) {
      e.printStackTrace();
      answer(x, 500, Map.of("code", "unexpected"));
    }
  }

  private static boolean is(String list, String what) { return list.equals("*") || List.of(list.split(" ")).contains(what); }

  private synchronized Object[] route(String path, JsonNode body) {
    if (path.equals("/api/settings")) return new Object[] {200, settings};
    if (path.startsWith("/internal/people/")) {
      Object p = people.get(URLDecoder.decode(path.substring(17), StandardCharsets.UTF_8));
      return p == null ? new Object[] {404, Map.of("code", "not_found", "message", "")} : new Object[] {200, p};
    }
    if (path.equals("/internal/prices")) {
      return new Object[] {200, Map.of("lines", body.get("skus").valueStream().map(s -> choices.get(s.asString())).filter(c -> c != null && c.live).map(this::shown).toList())};
    }
    if (path.equals("/internal/holds")) return hold(body.get("id").asString(), body.get("lines"));
    String[] p = path.split("/");
    Held h = holds.get(p[3]);
    if (p[4].equals("keep")) {
      if (h != null && h.everKept) return new Object[] {200, Map.of("ok", true)};
      if (h == null || !h.state.equals("held")) return new Object[] {409, Map.of("code", "expired", "message", "")};
      h.state = "kept";
      h.everKept = true;
      return new Object[] {200, Map.of("ok", true)};
    }
    if (h == null) {
      Held never = new Held();
      never.state = "released";
      holds.put(p[3], never);
    } else if (!h.state.equals("released")) {
      giveBack(h, body.path("lines").isArray() ? body.get("lines").valueStream().map(l -> l.get("sku").asString()).toList() : null);
    }
    return new Object[] {200, Map.of("ok", true)};
  }

  private Object[] hold(String id, JsonNode lines) {
    Held before = holds.get(id);
    if (before != null) return before.answer == null ? new Object[] {409, Map.of("code", "expired", "message", "")} : new Object[] {200, before.answer};
    List<Map<String, Object>> problems = new ArrayList<>(), shown = new ArrayList<>();
    Function<JsonNode, Choice> of = l -> choices.get(l.get("sku").asString());
    for (JsonNode l : lines) {
      Choice c = of.apply(l);
      int qty = l.get("qty").asInt();
      String sku = l.get("sku").asString();
      if (c == null || !c.live) problems.add(Map.of("sku", sku, "code", "gone", "message", "Gone.", "most", 0));
      else if (c.stock < qty) problems.add(Map.of("sku", sku, "code", c.stock == 0 ? "sold_out" : "fewer", "message", "Fewer.", "most", c.stock));
    }
    Held h = new Held();
    for (JsonNode l : lines) {
      Choice c = of.apply(l);
      if (c == null || !c.live) continue;
      if (problems.isEmpty()) { c.stock -= l.get("qty").asInt(); h.lines.put(c.sku, l.get("qty").asInt()); }
      Map<String, Object> line = new LinkedHashMap<>(shown(c));
      line.put("qty", l.get("qty").asInt());
      shown.add(line);
    }
    if (!problems.isEmpty()) h.state = "released";
    h.answer = Map.of("lines", shown, "problems", problems);
    holds.put(id, h);
    return new Object[] {200, h.answer};
  }

  private void giveBack(Held h, List<String> skus) {
    for (String sku : List.copyOf(h.lines.keySet())) {
      if (skus == null || skus.contains(sku)) choices.get(sku).stock += h.lines.remove(sku);
    }
    if (h.lines.isEmpty()) h.state = "released";
  }

  private Map<String, Object> shown(Choice c) {
    return Map.of("sku", c.sku, "workId", c.sku + "-work", "title", c.title, "label", c.label, "image", "art/" + c.sku + ".jpg", "artistId", c.artist,
        "artistName", Character.toUpperCase(c.artist.charAt(0)) + c.artist.substring(1), "price", c.price, "stock", c.stock);
  }

  private void answer(HttpExchange x, int status, Object body) throws IOException {
    byte[] bytes = json.writeValueAsBytes(body);
    x.getResponseHeaders().set("Content-Type", "application/json");
    x.sendResponseHeaders(status, bytes.length);
    try (var out = x.getResponseBody()) { out.write(bytes); }
  }
}
