package com.vinaykumarpatnaik.shops.orders;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Locale;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;

/** Order numbers, and the access key that opens one order without an account. */
@Component
class OrderKeys {
  /** No I, L, O or U, so a number can be read aloud. */
  private static final String LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  private static final Pattern NUMBER = Pattern.compile("[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}");

  private final SecureRandom random = new SecureRandom();
  private final SecretKeySpec secret;

  OrderKeys(OrderSettings settings) {
    secret = new SecretKeySpec(settings.secret().getBytes(StandardCharsets.UTF_8), "HmacSHA256");
  }

  String newNumber() {
    StringBuilder t = new StringBuilder(11);
    for (int i = 0; i < 10; i++) {
      if (i == 5) t.append('-');
      t.append(LETTERS.charAt(random.nextInt(32)));
    }
    return t.toString();
  }

  /** Reads what people really type: lower case, no dash, and the letters that look like digits. Null when it is no number. */
  static String readNumber(String typed) {
    if (typed == null || typed.length() > 40) return null;
    String t = typed.toUpperCase(Locale.ROOT).replaceAll("[\\s-]", "").replace('O', '0').replace('I', '1').replace('L', '1');
    if (t.length() != 10) return null;
    String id = t.substring(0, 5) + "-" + t.substring(5);
    return NUMBER.matcher(id).matches() ? id : null;
  }

  /** Worked out from the order number and the server's secret, so it is never stored and a copy of the database doesn't hold it. */
  String access(String id) { return sign("order:" + id); }

  boolean opens(String id, String access) {
    return MessageDigest.isEqual(access(id).getBytes(StandardCharsets.US_ASCII), (access == null ? "" : access).getBytes(StandardCharsets.UTF_8));
  }

  /** Tells two checkouts apart without keeping what was in them. Keyed, so it can't be used to test guesses about a buyer. */
  String mark(String content) { return sign("checkout:" + content); }

  private String sign(String text) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(secret);
      return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(text.getBytes(StandardCharsets.UTF_8)));
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }
}
