package com.vinaykumarpatnaik.shops.common;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Settings both services need. The app does not start when one is missing.
 *
 * @param serviceKey shared by the front door and the services; requests without it are refused
 * @param auth who signs the sign-in tokens
 */
@ConfigurationProperties("shops")
public record ShopSettings(String serviceKey, Auth auth) {
  public record Auth(String jwksUri, String issuer, String audience) {}

  public ShopSettings {
    if (serviceKey == null || serviceKey.length() < 24) throw new IllegalStateException("Set shops.service-key to at least 24 random characters.");
    if (auth == null || blank(auth.jwksUri) || blank(auth.issuer) || blank(auth.audience)) {
      throw new IllegalStateException("Set shops.auth.jwks-uri, shops.auth.issuer and shops.auth.audience.");
    }
  }

  private static boolean blank(String s) { return s == null || s.isBlank(); }
}
