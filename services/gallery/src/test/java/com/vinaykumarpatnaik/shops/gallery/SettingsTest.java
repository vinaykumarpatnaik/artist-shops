package com.vinaykumarpatnaik.shops.gallery;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import org.junit.jupiter.api.Test;
import com.vinaykumarpatnaik.shops.gallery.GallerySettings.Delivery;

class SettingsTest {
  private static final Delivery POST = new Delivery("post", "Post", "Soon", 900, null, true);

  private static GallerySettings with(String currency, String locale, String zone, List<String> countries, List<Delivery> delivery, int tax) {
    return new GallerySettings("Pretend Gallery", false, currency, locale, zone, countries, delivery, "Sales tax", tax, 20, 5, null);
  }

  @Test
  void saysWhichSettingIsWrong() {
    List<String> us = List.of("US");
    List<Delivery> post = List.of(POST);
    assertThatCode(() -> with("USD", "en-US", "UTC", us, post, 800)).doesNotThrowAnyException();
    assertThatThrownBy(() -> with("JPY", "en-US", "UTC", us, post, 800)).hasMessageContaining("shops.gallery.currency");
    assertThatThrownBy(() -> with(null, "en-US", "UTC", us, post, 800)).hasMessageContaining("shops.gallery.currency");
    assertThatThrownBy(() -> with("USD", "en_US", "UTC", us, post, 800)).hasMessageContaining("shops.gallery.locale");
    assertThatThrownBy(() -> with("USD", "en-US", "Mars/One", us, post, 800)).hasMessageContaining("shops.gallery.time-zone");
    assertThatThrownBy(() -> with("USD", "en-US", "UTC", List.of("USA"), post, 800)).hasMessageContaining("shops.gallery.countries");
    assertThatThrownBy(() -> with("USD", "en-US", "UTC", us, List.of(), 800)).hasMessageContaining("shops.gallery.delivery");
    assertThatThrownBy(() -> with("USD", "en-US", "UTC", us, List.of(POST, POST), 800)).hasMessageContaining("different short id");
    assertThatThrownBy(() -> with("USD", "en-US", "UTC", us, List.of(new Delivery("post", "Post", "", -1, null, true)), 800)).hasMessageContaining("prices in cents");
    assertThatThrownBy(() -> with("USD", "en-US", "UTC", us, post, 10_001)).hasMessageContaining("shops.gallery.tax-rate");
  }
}
