package com.vinaykumarpatnaik.shops.orders;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.util.Currency;
import java.util.Locale;
import org.springframework.stereotype.Component;

/** Amounts written for people: "$12.50", and "$12" when there are no cents. */
@Component
class Words {
  private final GallerySettings settings;

  Words(GallerySettings settings) { this.settings = settings; }

  /** How the gallery writes amounts. A refund never waits for the gallery only to know this. */
  Locale locale() {
    try {
      return Locale.forLanguageTag(settings.now().locale());
    } catch (Gallery.Away e) {
      return Locale.US;
    }
  }

  static String money(long amount, String currency, Locale locale) {
    Currency c = Currency.getInstance(currency);
    int digits = Math.max(0, c.getDefaultFractionDigits());
    BigDecimal value = BigDecimal.valueOf(amount, digits);
    NumberFormat format = NumberFormat.getCurrencyInstance(locale);
    format.setCurrency(c);
    format.setMaximumFractionDigits(digits);
    format.setMinimumFractionDigits(value.stripTrailingZeros().scale() <= 0 ? 0 : digits);
    return format.format(value);
  }
}
