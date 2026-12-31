package com.vinaykumarpatnaik.shops.orders;

import com.vinaykumarpatnaik.shops.common.Person;
import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.common.ServiceKeyFilter;
import com.vinaykumarpatnaik.shops.common.ShopSettings;
import com.vinaykumarpatnaik.shops.orders.Shapes.BasketLine;
import com.vinaykumarpatnaik.shops.orders.Shapes.QuoteProblem;
import com.vinaykumarpatnaik.shops.orders.Shapes.Settings;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Everything this service asks the gallery service. The gallery owns works, prices and stock. */
@Component
class Gallery {
  private static final Logger log = LoggerFactory.getLogger(Gallery.class);

  /** The gallery gave no useful answer. What it did with the request is not known. */
  static class Away extends Problem {
    Away() { this("We can't reach the gallery right now. Try again in a minute."); }

    Away(String message) { super(503, "gallery_away", message, Map.of()); }
  }

  /** The gallery is there, but it does not accept this one request. */
  static class Refused extends Away {}

  record Prices(List<Pricing.Item> lines) {}

  /** @param problems when there are any, nothing was taken */
  record Hold(List<Pricing.Item> lines, List<QuoteProblem> problems) {}

  private record Answer(int status, byte[] body) {
    boolean good() { return status >= 200 && status < 300; }
  }

  /** The role as text, so that upper and lower case are both understood. */
  private record PersonJson(String email, String name, String role, String artistId) {}

  private final RestClient http;
  private final JsonMapper json;

  Gallery(OrderSettings settings, ShopSettings shared, JsonMapper json) {
    HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(2))
        .proxy(HttpClient.Builder.NO_PROXY).build();
    JdkClientHttpRequestFactory requests = new JdkClientHttpRequestFactory(client);
    requests.setReadTimeout(Duration.ofSeconds(3));
    this.http = RestClient.builder().requestFactory(requests).baseUrl(settings.galleryUrl().toString())
        .defaultHeader(ServiceKeyFilter.HEADER, shared.serviceKey()).build();
    this.json = json;
  }

  Settings settings() { return read("settings", get("settings", "/api/settings"), Settings.class); }

  List<Pricing.Item> prices(List<String> skus) {
    if (skus.isEmpty()) return List.of();
    return read("prices", post("prices", "/internal/prices", Map.of("skus", skus)), Prices.class).lines();
  }

  /** Takes stock for all lines or for none. Asking again with the same id gives the first answer. */
  Hold hold(String id, List<BasketLine> lines) {
    Hold hold = read("hold", post("hold", "/internal/holds", Map.of("id", id, "lines", lines)), Hold.class);
    return new Hold(hold.lines() == null ? List.of() : hold.lines(), hold.problems() == null ? List.of() : hold.problems());
  }

  /** Makes the sale final. False when the hold is gone and the pieces may have been sold to someone else. */
  boolean keep(String id) {
    Answer a = post("keep", "/internal/holds/" + id + "/keep", Map.of());
    if (a.good()) return true;
    if (a.status() == 409 && "expired".equals(code(a))) return false;
    throw refused("keep", a);
  }

  /**
   * Gives stock back, also when the hold itself never arrived: the gallery then remembers not to take anything for it.
   *
   * @param lines null gives back everything that is still held; otherwise each of these goes back whole, once
   */
  void release(String id, List<BasketLine> lines) {
    Answer a = post("release", "/internal/holds/" + id + "/release", lines == null ? Map.of() : Map.of("lines", lines));
    if (!a.good()) throw refused("release", a);
  }

  Optional<Person> person(String email) {
    Answer a = get("person", "/internal/people/{email}", email);
    if (a.status() == 404 && "not_found".equals(code(a))) return Optional.empty();
    PersonJson p = read("person", a, PersonJson.class);
    if (p.role() == null) throw away("person", "no role");
    return Optional.of(new Person(p.email(), p.name(), Person.Role.valueOf(p.role().toUpperCase(Locale.ROOT)), p.artistId()));
  }

  private Answer get(String what, String path, Object... parts) { return send(what, http.get().uri(path, parts)); }

  private Answer post(String what, String path, Object body) {
    return send(what, http.post().uri(path).contentType(MediaType.APPLICATION_JSON).body(json.writeValueAsBytes(body)));
  }

  private Answer send(String what, RestClient.RequestHeadersSpec<?> request) {
    try {
      return request.accept(MediaType.APPLICATION_JSON).exchange((sent, got) -> new Answer(got.getStatusCode().value(), got.getBody().readAllBytes()));
    } catch (RestClientException e) {
      // The exception names the whole address, which can hold an email address, so it goes no further than its kind.
      Throwable cause = e.getMostSpecificCause();
      throw away(what, cause.getClass().getSimpleName());
    }
  }

  private <T> T read(String what, Answer a, Class<T> type) {
    if (!a.good()) throw refused(what, a);
    try {
      T value = json.readValue(a.body(), type);
      if (value != null) return value;
    } catch (JacksonException e) { /* told below, without quoting what was sent */ }
    throw away(what, "an answer in another form");
  }

  private String code(Answer a) {
    try {
      JsonNode node = json.readTree(a.body());
      return node == null ? "" : node.path("code").asString("");
    } catch (JacksonException e) {
      return "";
    }
  }

  private static Away refused(String what, Answer a) {
    Away away = away(what, "status " + a.status());
    return a.status() < 500 ? new Refused() : away;
  }

  private static Away away(String what, String why) {
    log.warn("The gallery did not answer '{}' as expected: {}", what, why);
    return new Away();
  }
}
