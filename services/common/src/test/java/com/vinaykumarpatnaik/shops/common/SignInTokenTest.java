package com.vinaykumarpatnaik.shops.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;

/** Tokens signed with the right key, but meant for somebody else or too old. */
class SignInTokenTest {
  private static final String ISSUER = "https://sign-in.example", AUDIENCE = "artist-shops";
  private static HttpServer keys;
  private static RSAKey key, stranger;
  private static JwtDecoder decoder;

  @BeforeAll
  static void start() throws Exception {
    key = new RSAKeyGenerator(2048).keyID("one").generate();
    stranger = new RSAKeyGenerator(2048).keyID("one").generate();
    byte[] body = new JWKSet(key.toPublicJWK()).toString().getBytes(StandardCharsets.UTF_8);
    keys = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    keys.createContext("/", x -> { x.getResponseHeaders().add("Content-Type", "application/json"); x.sendResponseHeaders(200, body.length); try (var out = x.getResponseBody()) { out.write(body); } });
    keys.start();
    decoder = new CommonConfig().jwtDecoder(new ShopSettings("a-service-key-only-for-tests", new ShopSettings.Auth("http://127.0.0.1:" + keys.getAddress().getPort() + "/", ISSUER, AUDIENCE)));
  }

  @AfterAll
  static void stop() { keys.stop(0); }

  @Test
  void theRightTokenIsRead() throws Exception {
    assertThat(decoder.decode(token(key, ISSUER, AUDIENCE, 60)).getClaimAsString("email")).isEqualTo("a@pretend.example");
  }

  @Test
  void anyOtherIsRefused() throws Exception {
    for (String wrong : new String[] {token(key, "https://other.example", AUDIENCE, 60), token(key, ISSUER, "another-app", 60), token(key, ISSUER, null, 60), token(key, ISSUER, AUDIENCE, -3600), token(stranger, ISSUER, AUDIENCE, 60)}) {
      assertThatThrownBy(() -> decoder.decode(wrong)).isInstanceOf(JwtException.class);
    }
  }

  private static String token(RSAKey by, String issuer, String audience, long seconds) throws Exception {
    var claims = new JWTClaimsSet.Builder().issuer(issuer).claim("email", "a@pretend.example").issueTime(Date.from(Instant.now().minus(Duration.ofHours(2)))).expirationTime(Date.from(Instant.now().plusSeconds(seconds)));
    if (audience != null) claims.audience(audience);
    var jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID("one").build(), claims.build());
    jwt.sign(new RSASSASigner(by));
    return jwt.serialize();
  }
}
