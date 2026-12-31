package com.vinaykumarpatnaik.shops.gallery;

import java.util.Locale;
import com.vinaykumarpatnaik.shops.common.Person;

/** A signed-in person, as the studio and the office see them. */
record Me(String email, String name, String role, String artistId) {
  static Me of(Person p) { return new Me(p.email(), p.name(), p.role().name().toLowerCase(Locale.ROOT), p.artistId()); }
}
