package com.vinaykumarpatnaik.shops.gallery;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.vinaykumarpatnaik.shops.common.Problem;
import com.vinaykumarpatnaik.shops.common.Text;

/** Pictures artists upload. They are cleaned before they are stored, and never change after. */
@Service
class Pictures {
  static final int MAX_BYTES = 700 * 1024;
  static final int MAX_EACH = 200;
  private static final Pattern NAME = Pattern.compile("[0-9a-f]{32}");
  private static final Pattern UPLOADED = Pattern.compile("pictures/([0-9a-f]{32})\\.jpg");
  private static final Pattern DRAWN = Pattern.compile("art/([a-z0-9-]+)\\.svg");

  record Saved(String image, int width, int height) {}

  private final JdbcClient db;
  private final ArtistStore artists;
  private final Clock clock;

  Pictures(JdbcClient db, ArtistStore artists, Clock clock) {
    this.db = db;
    this.artists = artists;
    this.clock = clock;
  }

  @Transactional
  Saved add(String artistId, String base64) {
    Jpeg picture = read(base64);
    String name = name(artistId, picture.data());
    // One upload at a time for each artist, so two at once can't both take the last place.
    artists.lock(artistId).orElseThrow(Problem::forbidden);
    db.sql("DELETE FROM pictures WHERE artist_id = :artist AND NOT used AND created_at < :before AND name <> :name")
        .param("artist", artistId).param("before", clock.millis() - Duration.ofDays(1).toMillis()).param("name", name).update();
    int others = db.sql("SELECT count(*) FROM pictures WHERE artist_id = :artist AND name <> :name").param("artist", artistId).param("name", name).query(Integer.class).single();
    if (others >= MAX_EACH) {
      throw Problem.conflict("too_many", "You have " + MAX_EACH + " pictures, the most there is room for. Pictures no work has used are cleared after a day.");
    }
    db.sql("INSERT INTO pictures (name, artist_id, data, width, height, created_at) VALUES (:name, :artist, :data, :width, :height, :now) ON CONFLICT (name) DO UPDATE SET created_at = excluded.created_at")
        .param("name", name).param("artist", artistId).param("data", picture.data()).param("width", picture.width()).param("height", picture.height())
        .param("now", clock.millis()).update();
    return new Saved("pictures/" + name + ".jpg", picture.width(), picture.height());
  }

  Optional<byte[]> find(String name) {
    if (!NAME.matcher(name).matches()) return Optional.empty();
    return db.sql("SELECT data FROM pictures WHERE name = :name").param("name", name).query((row, n) -> row.getBytes(1)).optional();
  }

  /** True when this artist may show the image: a drawing that ships with the shop, or a picture they uploaded, which is kept from now on. */
  boolean use(String artistId, String image) {
    Matcher drawn = DRAWN.matcher(image);
    if (drawn.matches()) return Text.isSlug(drawn.group(1));
    Matcher uploaded = UPLOADED.matcher(image);
    return uploaded.matches()
        && db.sql("UPDATE pictures SET used = TRUE WHERE name = :name AND artist_id = :artist").param("name", uploaded.group(1)).param("artist", artistId).update() == 1;
  }

  private static Jpeg read(String base64) {
    if (base64 == null || base64.isEmpty()) throw problem("Choose a picture.");
    if (base64.length() > MAX_BYTES / 3 * 4 + 8) throw tooBig();
    try {
      byte[] data = Base64.getDecoder().decode(base64);
      if (data.length > MAX_BYTES) throw tooBig();
      return Jpeg.clean(data);
    } catch (IllegalArgumentException e) {
      throw problem("The picture didn't arrive whole. Try again.");
    } catch (Jpeg.Unreadable e) {
      throw problem(e.getMessage());
    }
  }

  private static Problem tooBig() { return problem("This picture is too big. Make it 700 KB or smaller."); }

  private static Problem problem(String message) { return Problem.fields(Map.of("image", message)); }

  /** Made from the artist and the picture, so sending the same one again doesn't store it twice, and no one can guess another's. */
  private static String name(String artistId, byte[] data) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      digest.update((artistId + "\n").getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest.digest(data), 0, 16);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
