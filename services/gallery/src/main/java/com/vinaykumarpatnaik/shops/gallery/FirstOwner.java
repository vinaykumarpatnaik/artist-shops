package com.vinaykumarpatnaik.shops.gallery;

import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import com.vinaykumarpatnaik.shops.common.Person;
import com.vinaykumarpatnaik.shops.common.Text;

/** Someone has to be able to open the office of a new gallery. The address comes from the server's settings, never from a request. */
@Component
class FirstOwner implements ApplicationRunner {
  private final PersonStore people;
  private final String email;
  private final String name;

  FirstOwner(PersonStore people, @Value("${shops.first-owner.email}") String email, @Value("${shops.first-owner.name}") String name) {
    this.people = people;
    this.email = email.strip().toLowerCase(Locale.ROOT);
    this.name = name.strip();
  }

  @Override
  public void run(ApplicationArguments args) {
    if (email.isEmpty()) return;
    if (!Text.isEmail(email)) throw new IllegalStateException("Set shops.first-owner.email to an email address, or leave it empty.");
    people.add(new Person(email, name.isEmpty() ? "Gallery owner" : name, Person.Role.OWNER, null));
    if (people.find(email).orElseThrow().role() != Person.Role.OWNER) {
      throw new IllegalStateException("shops.first-owner.email already signs in for an artist. Use another address.");
    }
  }
}
