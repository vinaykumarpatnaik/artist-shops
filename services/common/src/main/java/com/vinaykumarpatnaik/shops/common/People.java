package com.vinaykumarpatnaik.shops.common;

import java.util.Optional;

/** Who a signed-in email address belongs to. A valid sign-in alone opens nothing. */
public interface People {
  Optional<Person> find(String email);
}
