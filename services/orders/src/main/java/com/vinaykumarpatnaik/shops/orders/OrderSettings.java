package com.vinaykumarpatnaik.shops.orders;

import java.net.URI;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param galleryUrl where the gallery service answers
 * @param secret makes the access keys of single orders
 * @param platformFee what the gallery keeps of the goods, in basis points
 */
@ConfigurationProperties("shops.orders")
public record OrderSettings(URI galleryUrl, String secret, int platformFee) {
  public OrderSettings {
    if (galleryUrl == null || galleryUrl.getHost() == null) throw new IllegalStateException("Set shops.orders.gallery-url to the address of the gallery service.");
    if (secret == null || secret.length() < 32) throw new IllegalStateException("Set shops.orders.secret to at least 32 random characters.");
    if (platformFee < 0 || platformFee > 10_000) throw new IllegalStateException("Set shops.orders.platform-fee to 0 up to 10000 basis points.");
  }
}
