package com.vinaykumarpatnaik.shops.gallery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Random;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import org.junit.jupiter.api.Test;

class JpegTest {
  static byte[] photo(int width, int height) throws Exception { return photo(width, height, false); }

  private static byte[] photo(int width, int height, boolean progressive) throws Exception {
    BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
    for (int x = 0; x < width; x++) for (int y = 0; y < height; y++) image.setRGB(x, y, new Color(x * 7 % 256, y * 5 % 256, x * y % 256).getRGB());
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    var writer = ImageIO.getImageWritersByFormatName("jpeg").next();
    var how = writer.getDefaultWriteParam();
    if (progressive) how.setProgressiveMode(ImageWriteParam.MODE_DEFAULT);
    try (var stream = ImageIO.createImageOutputStream(out)) {
      writer.setOutput(stream);
      writer.write(null, new IIOImage(image, null, null), how);
    }
    writer.dispose();
    return out.toByteArray();
  }

  private static byte[] segment(int marker, String text) {
    byte[] body = text.getBytes(StandardCharsets.ISO_8859_1);
    byte[] out = new byte[body.length + 4];
    out[0] = (byte) 0xFF;
    out[1] = (byte) marker;
    out[2] = (byte) ((body.length + 2) >> 8);
    out[3] = (byte) (body.length + 2);
    System.arraycopy(body, 0, out, 4, body.length);
    return out;
  }

  private static byte[] join(byte[]... parts) {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    for (byte[] p : parts) out.writeBytes(p);
    return out.toByteArray();
  }

  /** Puts pieces straight after the start of the picture. */
  private static byte[] with(byte[] photo, byte[]... pieces) {
    return join(Arrays.copyOf(photo, 2), join(pieces), Arrays.copyOfRange(photo, 2, photo.length));
  }

  static byte[] withNotes(byte[] photo) {
    return with(photo, segment(0xE1, "Exif\0\0secret place"), segment(0xE1, "http://ns.adobe.com/xap/1.0/\0secret"), segment(0xFE, "secret note"), segment(0xED, "Photoshop secret"));
  }

  private static String text(byte[] data) { return new String(data, StandardCharsets.ISO_8859_1); }

  @Test
  void keepsThePictureAndDropsTheRest() throws Exception {
    for (boolean progressive : new boolean[] {false, true}) {
      byte[] photo = photo(123, 77, progressive);
      Jpeg clean = Jpeg.clean(join(withNotes(photo), "secret after the end".getBytes(StandardCharsets.US_ASCII)));
      assertThat(clean.width()).isEqualTo(123);
      assertThat(clean.height()).isEqualTo(77);
      assertThat(text(clean.data())).doesNotContain("secret", "Exif", "Photoshop");
      BufferedImage before = ImageIO.read(new ByteArrayInputStream(photo));
      BufferedImage after = ImageIO.read(new ByteArrayInputStream(clean.data()));
      assertThat(after.getRGB(0, 0, 123, 77, null, 0, 123)).isEqualTo(before.getRGB(0, 0, 123, 77, null, 0, 123));
      // Nothing is left for a second pass to find.
      assertThat(Jpeg.clean(clean.data()).data()).isEqualTo(clean.data());
    }
  }

  @Test
  void dropsEveryApplicationNoteButColor() throws Exception {
    byte[] photo = photo(8, 8);
    for (int marker = 0xE1; marker <= 0xEF; marker++) {
      assertThat(text(Jpeg.clean(with(photo, segment(marker, "hidden secret"))).data())).as("marker %x", marker).doesNotContain("secret");
    }
    assertThat(text(Jpeg.clean(with(photo, segment(0xE2, "ICC_PROFILE\0\1\1colors"))).data())).contains("ICC_PROFILE\0\1\1colors");
    assertThat(text(Jpeg.clean(with(photo, segment(0xE2, "MPF\0secret"))).data())).doesNotContain("MPF");
    String adobe = text(Jpeg.clean(with(photo, segment(0xEE, "Adobe\0d\0\0\0\0\1secret"))).data());
    assertThat(adobe).contains("Adobe\0d\0\0\0\0\1").doesNotContain("secret");
    String header = text(Jpeg.clean(with(photo, segment(0xE0, "JFXX\0secret"), segment(0xE0, "JFIF\0\1\1\0\0\1\0\1\1\1secret"))).data());
    assertThat(header).contains("JFIF").doesNotContain("secret", "JFXX");
  }

  @Test
  void readsTheSizeFromTheFrameAndLimitsIt() throws Exception {
    byte[] photo = photo(16, 16);
    int frame = text(photo).indexOf("\u00ff\u00c0");
    byte[] wide = photo.clone();
    wide[frame + 7] = (byte) (6001 >> 8);
    wide[frame + 8] = (byte) 6001;
    assertThatThrownBy(() -> Jpeg.clean(wide)).isInstanceOf(Jpeg.Unreadable.class).hasMessageContaining("too large");
    wide[frame + 8] = (byte) 6000;
    assertThat(Jpeg.clean(wide).width()).isEqualTo(6000);
    byte[] flat = photo.clone();
    flat[frame + 5] = 0;
    flat[frame + 6] = 0;
    assertThatThrownBy(() -> Jpeg.clean(flat)).isInstanceOf(Jpeg.Unreadable.class);
  }

  @Test
  void refusesWhatIsNotAWholeJpeg() throws Exception {
    byte[] photo = photo(16, 16);
    for (int length = 0; length < photo.length; length++) {
      byte[] cut = Arrays.copyOf(photo, length);
      assertThatThrownBy(() -> Jpeg.clean(cut)).as("first %d bytes", length).isInstanceOf(Jpeg.Unreadable.class);
    }
    byte[] png = {(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10};
    assertThatThrownBy(() -> Jpeg.clean(png)).hasMessageContaining("isn't a JPEG");
    int frame = text(photo).indexOf("\u00ff\u00c0");
    byte[] twoFrames = join(Arrays.copyOf(photo, frame), Arrays.copyOfRange(photo, frame, frame + 19), Arrays.copyOfRange(photo, frame, photo.length));
    assertThatThrownBy(() -> Jpeg.clean(twoFrames)).isInstanceOf(Jpeg.Unreadable.class);
    byte[] arithmetic = photo.clone();
    arithmetic[frame + 1] = (byte) 0xC9;
    assertThatThrownBy(() -> Jpeg.clean(arithmetic)).isInstanceOf(Jpeg.Unreadable.class);
    assertThatThrownBy(() -> Jpeg.clean(new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xD9})).isInstanceOf(Jpeg.Unreadable.class);
  }

  /** Whatever arrives, the answer is a picture or a plain refusal, never a crash. */
  @Test
  void survivesDamage() throws Exception {
    byte[] photo = withNotes(photo(24, 24));
    Random random = new Random(7);
    for (int i = 0; i < 20_000; i++) {
      byte[] damaged = photo.clone();
      for (int n = 0; n < 1 + i % 4; n++) damaged[random.nextInt(damaged.length)] = (byte) random.nextInt(256);
      assertThatCode(() -> {
        try {
          Jpeg.clean(damaged);
        } catch (Jpeg.Unreadable refused) { /* fine */ }
      }).doesNotThrowAnyException();
    }
  }
}
