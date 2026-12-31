package com.vinaykumarpatnaik.shops.gallery;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import com.vinaykumarpatnaik.shops.common.Person;
import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.common.ShopSettings;

/** Lets anyone try the demo as one of its people, without a password. None of this exists outside the demo profile. */
@Profile("demo")
@RestController
class DemoSignIn {
  private static final Duration LASTS = Duration.ofHours(8);

  record SignIn(String email) {}

  private final PersonStore people;
  private final ShopSettings.Auth auth;
  private final Clock clock;
  private final RSAKey key;
  private final JwtEncoder encoder;

  DemoSignIn(PersonStore people, ShopSettings settings, Clock clock) throws JOSEException {
    this.people = people;
    this.auth = settings.auth();
    this.clock = clock;
    // A new key at every start, so no token outlives the demo that made it.
    this.key = new RSAKeyGenerator(2048).keyID(UUID.randomUUID().toString()).generate();
    this.encoder = new NimbusJwtEncoder(new ImmutableJWKSet<>(new JWKSet(key)));
  }

  @GetMapping("/api/demo/people")
  Map<String, List<Me>> people() { return Map.of("people", people.all().stream().map(Me::of).toList()); }

  @PostMapping("/api/demo/sign-in")
  Map<String, String> signIn(@RequestBody SignIn given) {
    Person person = people.find(given.email() == null ? "" : given.email().strip().toLowerCase(Locale.ROOT)).orElseThrow(() -> Problem.missing("This person"));
    Instant now = clock.instant();
    JwtClaimsSet claims = JwtClaimsSet.builder().issuer(auth.issuer()).audience(List.of(auth.audience())).subject(person.email()).claim("email", person.email())
        .issuedAt(now).expiresAt(now.plus(LASTS)).build();
    return Map.of("token", encoder.encode(JwtEncoderParameters.from(JwsHeader.with(SignatureAlgorithm.RS256).keyId(key.getKeyID()).build(), claims)).getTokenValue());
  }

  @GetMapping("/internal/jwks")
  Map<String, Object> keys() { return new JWKSet(key.toPublicJWK()).toJSONObject(); }

  @Profile("demo")
  @Configuration
  static class OpenKeys {
    /** The services check tokens with a plain request, as they would with a real sign-in provider. A public key needs no guarding. */
    @Bean
    @Order(1)
    SecurityFilterChain publicKeys(HttpSecurity http) throws Exception {
      return http.securityMatcher("/internal/jwks").authorizeHttpRequests(a -> a.anyRequest().permitAll()).build();
    }
  }
}
