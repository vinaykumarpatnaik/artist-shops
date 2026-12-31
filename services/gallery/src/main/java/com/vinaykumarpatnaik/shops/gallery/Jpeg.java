package com.vinaykumarpatnaik.shops.gallery;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * A JPEG with everything that isn't the picture left out: no location, camera, thumbnail, comment, or data hidden after the end.
 * The file is walked by hand, piece by piece, and anything that doesn't fit the format is refused.
 */
record Jpeg(byte[] data, int width, int height) {
  static final int MAX_SIDE = 6000;

  static class Unreadable extends Exception {
    Unreadable(String message) { super(message, null, false, false); }
  }

  private static final int SOI = 0xD8;
  private static final int EOI = 0xD9;
  private static final int SOS = 0xDA;
  private static final byte[] JFIF = "JFIF\0".getBytes(StandardCharsets.US_ASCII);
  private static final byte[] ICC = "ICC_PROFILE\0".getBytes(StandardCharsets.US_ASCII);
  private static final byte[] ADOBE = "Adobe".getBytes(StandardCharsets.US_ASCII);

  static Jpeg clean(byte[] in) throws Unreadable {
    if (in.length < 4 || u8(in, 0) != 0xFF || u8(in, 1) != SOI) throw new Unreadable("This isn't a JPEG picture. Save it as a JPEG and try again.");
    ByteArrayOutputStream out = new ByteArrayOutputStream(in.length);
    marker(out, SOI);
    int width = 0;
    int height = 0;
    boolean scanned = false;
    int at = 2;
    while (true) {
      if (at + 1 >= in.length || u8(in, at) != 0xFF) throw damaged();
      // Any number of FF bytes may stand before a marker.
      while (at + 1 < in.length && u8(in, at + 1) == 0xFF) at++;
      if (at + 1 >= in.length) throw damaged();
      int marker = u8(in, at + 1);
      at += 2;

      if (marker == EOI) {
        if (!scanned) throw damaged();
        marker(out, EOI);
        return new Jpeg(out.toByteArray(), width, height);
      }

      if (at + 2 > in.length) throw damaged();
      int length = u16(in, at);
      if (length < 2 || at + length > in.length) throw damaged();
      byte[] body = Arrays.copyOfRange(in, at + 2, at + length);
      at += length;

      switch (marker) {
        // Tables the picture needs: Huffman codes, quantization, restart interval.
        case 0xC4, 0xDB, 0xDD -> segment(out, marker, body);
        // The frame. Browsers show these three kinds and no others.
        case 0xC0, 0xC1, 0xC2 -> {
          if (width != 0 || body.length < 6 || body.length != 6 + 3 * u8(body, 5)) throw damaged();
          int parts = u8(body, 5);
          if (u8(body, 0) != 8 || parts != 1 && parts != 3 && parts != 4) throw new Unreadable("This kind of JPEG can't be shown on the web. Save it as a standard JPEG and try again.");
          height = u16(body, 1);
          width = u16(body, 3);
          if (width == 0 || height == 0) throw damaged();
          if (width > MAX_SIDE || height > MAX_SIDE) throw new Unreadable("This picture is too large. Make each side " + MAX_SIDE + " pixels or less.");
          segment(out, marker, body);
        }
        case SOS -> {
          if (width == 0 || body.length < 1 || body.length != 4 + 2 * u8(body, 0)) throw damaged();
          segment(out, marker, body);
          int end = endOfScan(in, at);
          if (end == at) throw damaged();
          out.write(in, at, end - at);
          at = end;
          scanned = true;
        }
        // The basic header is rewritten without its thumbnail, which can show what was cropped away.
        case 0xE0 -> {
          if (starts(body, JFIF) && body.length >= 14) {
            byte[] plain = Arrays.copyOf(body, 14);
            plain[12] = 0;
            plain[13] = 0;
            segment(out, marker, plain);
          }
        }
        // Without its color profile, or Adobe's note on how color is stored, a picture can come out in the wrong colors.
        case 0xE2 -> { if (starts(body, ICC)) segment(out, marker, body); }
        case 0xEE -> { if (starts(body, ADOBE) && body.length >= 12) segment(out, marker, Arrays.copyOf(body, 12)); }
        // Exif with its location, editing history, other notes, and comments.
        case 0xE1, 0xE3, 0xE4, 0xE5, 0xE6, 0xE7, 0xE8, 0xE9, 0xEA, 0xEB, 0xEC, 0xED, 0xEF, 0xFE -> { }
        default -> throw damaged();
      }
    }
  }

  /** Inside a scan, FF is always followed by 00 or a restart marker. Anything else begins the next piece. */
  private static int endOfScan(byte[] in, int from) throws Unreadable {
    for (int i = from; i + 1 < in.length; i++) {
      if (u8(in, i) != 0xFF) continue;
      int next = u8(in, i + 1);
      if (next == 0 || next >= 0xD0 && next <= 0xD7) i++;
      else return i;
    }
    throw damaged();
  }

  private static Unreadable damaged() { return new Unreadable("This picture is damaged or incomplete. Save it again as a JPEG and try once more."); }

  private static void marker(ByteArrayOutputStream out, int marker) {
    out.write(0xFF);
    out.write(marker);
  }

  private static void segment(ByteArrayOutputStream out, int marker, byte[] body) {
    marker(out, marker);
    out.write((body.length + 2) >> 8);
    out.write(body.length + 2);
    out.writeBytes(body);
  }

  private static boolean starts(byte[] body, byte[] with) {
    return body.length >= with.length && Arrays.equals(body, 0, with.length, with, 0, with.length);
  }

  private static int u8(byte[] b, int at) { return b[at] & 0xFF; }

  private static int u16(byte[] b, int at) { return u8(b, at) << 8 | u8(b, at + 1); }
}
