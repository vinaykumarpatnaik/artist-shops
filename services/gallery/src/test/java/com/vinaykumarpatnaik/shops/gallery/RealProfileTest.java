package com.vinaykumarpatnaik.shops.gallery;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.ApplicationContext;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/** Without the demo profile there is no way in without a real sign-in, and no demo data. */
@SpringBootTest(properties = {
    "DB_URL=jdbc:postgresql://127.0.0.1:5432/gallery_test", "DB_USER=shops", "DB_PASSWORD=shops", "SERVICE_KEY=" + GalleryTest.KEY,
    "AUTH_JWKS_URI=http://127.0.0.1:9/keys", "AUTH_ISSUER=https://sign-in.example.test", "AUTH_AUDIENCE=gallery", "OWNER_EMAIL=First@Example.test", "shops.holds.check-every=PT24H"})
@AutoConfigureMockMvc
class RealProfileTest {
  @Autowired MockMvcTester mvc;
  @Autowired ApplicationContext context;
  @Autowired JdbcClient db;

  @Test
  void hasNoDemoDoors() {
    assertThat(context.getBeanNamesForType(DemoSignIn.class)).isEmpty();
    assertThat(context.getBeanNamesForType(DemoData.class)).isEmpty();
    assertThat(mvc.get().uri("/api/demo/people").header("X-Service-Key", GalleryTest.KEY)).hasStatus(404);
    assertThat(mvc.post().uri("/api/demo/sign-in").header("X-Service-Key", GalleryTest.KEY).contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"first@example.test\"}")).hasStatus(404);
    assertThat(mvc.get().uri("/internal/jwks").header("X-Service-Key", GalleryTest.KEY)).hasStatus(404);
    assertThat(mvc.get().uri("/internal/jwks")).hasStatus(403);
    assertThat(mvc.get().uri("/api/settings").header("X-Service-Key", GalleryTest.KEY)).bodyText().contains("\"demo\":false");
  }

  @Test
  void startsWithTheOwnerFromTheSettings() {
    assertThat(db.sql("SELECT role FROM people WHERE email = 'first@example.test'").query(String.class).single()).isEqualTo("OWNER");
  }
}
