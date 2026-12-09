package io.mateu.core.infra.security.stepup;

import java.nio.ByteBuffer;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** RFC 6238 time-based one-time codes: HMAC-SHA1, 6 digits, 30-second steps. */
public final class Totp {

  public static final int DIGITS = 6;
  public static final long STEP_SECONDS = 30;

  private Totp() {}

  /** The code for {@code base32Secret} at the 30-second step containing {@code epochSecond}. */
  public static String code(String base32Secret, long epochSecond) {
    return codeAt(base32(base32Secret), Math.floorDiv(epochSecond, STEP_SECONDS));
  }

  /**
   * The step whose code {@code typed} is, among now and one step either side (clock drift); -1 when
   * none matches (or the secret / the code is not usable).
   */
  public static long matchingStep(String base32Secret, String typed, long epochSecond) {
    if (base32Secret == null || typed == null) {
      return -1;
    }
    var code = typed.replaceAll("\\s", "");
    if (!code.matches("\\d{" + DIGITS + "}")) {
      return -1;
    }
    byte[] key;
    try {
      key = base32(base32Secret);
    } catch (IllegalArgumentException e) {
      return -1;
    }
    if (key.length == 0) {
      return -1;
    }
    var now = Math.floorDiv(epochSecond, STEP_SECONDS);
    for (long step = now - 1; step <= now + 1; step++) {
      if (java.security.MessageDigest.isEqual(codeAt(key, step).getBytes(), code.getBytes())) {
        return step;
      }
    }
    return -1;
  }

  static String codeAt(byte[] key, long step) {
    try {
      var mac = Mac.getInstance("HmacSHA1");
      mac.init(new SecretKeySpec(key, "HmacSHA1"));
      var hash = mac.doFinal(ByteBuffer.allocate(8).putLong(step).array());
      int offset = hash[hash.length - 1] & 0x0f;
      int binary =
          ((hash[offset] & 0x7f) << 24)
              | ((hash[offset + 1] & 0xff) << 16)
              | ((hash[offset + 2] & 0xff) << 8)
              | (hash[offset + 3] & 0xff);
      return String.format("%0" + DIGITS + "d", binary % 1_000_000);
    } catch (java.security.GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  /** RFC 4648 Base32, case-insensitive, spaces and padding ignored. */
  static byte[] base32(String text) {
    var clean = text.replaceAll("[\\s=-]", "").toUpperCase(java.util.Locale.ROOT);
    var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    var out = new java.io.ByteArrayOutputStream();
    int buffer = 0;
    int bits = 0;
    for (char c : clean.toCharArray()) {
      int value = alphabet.indexOf(c);
      if (value < 0) {
        throw new IllegalArgumentException("Not Base32");
      }
      buffer = (buffer << 5) | value;
      bits += 5;
      if (bits >= 8) {
        out.write((buffer >> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    return out.toByteArray();
  }
}
