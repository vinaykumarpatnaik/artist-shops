package com.vinaykumarpatnaik.shops.gallery;

import java.time.DateTimeException;
import java.time.ZoneId;
import java.util.Currency;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.boot.context.properties.ConfigurationProperties;
import com.vinaykumarpatnaik.shops.common.Money;
import com.vinaykumarpatnaik.shops.common.Text;

/** What the whole gallery agrees on. Sent to browsers and the orders service as it is, so nothing private belongs here. The credit is a line for the foot of the shop, or null. */
@ConfigurationProperties("shops.gallery")
public record GallerySettings(String name, boolean demo, String currency, String locale, String timeZone, List<String> countries,
    List<Delivery> delivery, String taxName, int taxRate, int maxLines, int maxEach, String credit) {
  /**
   * @param freeFrom goods of this much or more travel free; null when they never do
   * @param address whether the buyer needs to give one
   */
  public record Delivery(String id, String name, String note, long price, Long freeFrom, boolean address) {}

  public GallerySettings {
    need(name != null && !name.isBlank(), "name", "the gallery's name");
    need(isCurrency(currency), "currency", "a currency code with cents, such as USD");
    need(locale != null && !locale.isBlank() && Locale.forLanguageTag(locale).toLanguageTag().equals(locale), "locale", "a language and country, such as en-US");
    need(isZone(timeZone), "time-zone", "a time zone, such as America/Los_Angeles");
    need(countries != null && !countries.isEmpty() && Set.of(Locale.getISOCountries()).containsAll(countries), "countries", "one or more two-letter country codes");
    need(delivery != null && !delivery.isEmpty(), "delivery", "at least one way to deliver");
    Set<String> ids = new HashSet<>();
    for (Delivery d : delivery) {
      need(d.id != null && Text.isSlug(d.id) && ids.add(d.id), "delivery.id", "a different short id for each way, such as post");
      need(d.name != null && !d.name.isBlank() && d.note != null, "delivery." + d.id, "a name and a note");
      need(Money.valid(d.price) && (d.freeFrom == null || Money.valid(d.freeFrom)), "delivery." + d.id, "prices in cents, zero or more");
    }
    need(taxName != null && !taxName.isBlank(), "tax-name", "what the tax is called");
    need(taxRate >= 0 && taxRate <= 10_000, "tax-rate", "hundredths of a percent, from 0 to 10000");
    need(maxLines >= 1 && maxLines <= 100, "max-lines", "a number from 1 to 100");
    need(maxEach >= 1 && maxEach <= 1000, "max-each", "a number from 1 to 1000");
    need(credit == null || !credit.isBlank(), "credit", "a line for the foot of the shop, or leave it out");
    countries = List.copyOf(countries);
    delivery = List.copyOf(delivery);
  }

  private static void need(boolean ok, String setting, String what) {
    if (!ok) throw new IllegalStateException("Set shops.gallery." + setting + " to " + what + ".");
  }

  private static boolean isCurrency(String code) {
    return Currency.getAvailableCurrencies().stream().anyMatch(c -> c.getCurrencyCode().equals(code) && c.getDefaultFractionDigits() == 2);
  }

  private static boolean isZone(String zone) {
    try {
      return zone != null && ZoneId.of(zone) != null;
    } catch (DateTimeException e) {
      return false;
    }
  }
}
