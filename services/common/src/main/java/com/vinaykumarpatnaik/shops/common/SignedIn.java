package com.vinaykumarpatnaik.shops.common;

import java.util.Locale;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

/** The one place that answers "who is asking, and may they?". Every studio and office operation starts here. */
@Component
public class SignedIn {
  private final People people;

  public SignedIn(People people) { this.people = people; }

  /** An artist, always with the id of their own shop. Callers must use that id, never one from the request. */
  public Person artist() {
    Person p = person();
    if (p.role() != Person.Role.ARTIST || p.artistId() == null) throw Problem.forbidden();
    return p;
  }

  public Person owner() {
    Person p = person();
    if (p.role() != Person.Role.OWNER) throw Problem.forbidden();
    return p;
  }

  public Person person() {
    if (SecurityContextHolder.getContext().getAuthentication() instanceof JwtAuthenticationToken token) {
      String email = token.getToken().getClaimAsString("email");
      if (email != null) return people.find(email.toLowerCase(Locale.ROOT)).orElseThrow(Problem::forbidden);
    }
    throw Problem.forbidden();
  }
}
