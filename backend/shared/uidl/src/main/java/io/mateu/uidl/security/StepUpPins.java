package io.mateu.uidl.security;

import io.mateu.uidl.annotations.Experimental;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.spec.InvalidKeySpecException;
import java.util.Base64;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/**
 * The app's store of step-up PINs, HASHED: supply it as a bean and Mateu's {@code pin} verifier
 * (the caller's own PIN) is active; with a {@link StepUpDirectory} also {@code supervisor-pin}
 * (another user's id + PIN). Mateu compares in constant time, limits attempts per caller and locks
 * a user id out after repeated failures.
 *
 * <p>Store what {@link #hash(String)} answers ({@code pbkdf2-sha256$<iterations>$<salt>$<hash>}),
 * never the PIN.
 */
@Experimental("Step-up verifiers (3.4)")
@FunctionalInterface
public interface StepUpPins {

  /** PBKDF2 iterations {@link #hash(String)} uses (OWASP 2023 guidance for PBKDF2-HMAC-SHA256). */
  int ITERATIONS = 600_000;

  /** The stored hash of {@code userId}'s PIN ({@link #hash(String)}'s format), or null. */
  String pinHashFor(String userId);

  /** The value to store for {@code pin}: PBKDF2-HMAC-SHA256, random 16-byte salt. */
  static String hash(String pin) {
    return hash(pin, ITERATIONS);
  }

  /** {@link #hash(String)} with a number of iterations of your own (tests: fewer). */
  static String hash(String pin, int iterations) {
    if (pin == null || pin.isEmpty()) {
      throw new IllegalArgumentException("A PIN cannot be empty");
    }
    var salt = new byte[16];
    new SecureRandom().nextBytes(salt);
    var b64 = Base64.getEncoder().withoutPadding();
    return "pbkdf2-sha256$"
        + iterations
        + "$"
        + b64.encodeToString(salt)
        + "$"
        + b64.encodeToString(derive(pin, salt, iterations));
  }

  /** PBKDF2-HMAC-SHA256 of {@code pin}, 32 bytes. */
  static byte[] derive(String pin, byte[] salt, int iterations) {
    var spec = new PBEKeySpec(pin.toCharArray(), salt, iterations, 256);
    try {
      return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
    } catch (java.security.NoSuchAlgorithmException | InvalidKeySpecException e) {
      throw new IllegalStateException(e);
    } finally {
      spec.clearPassword();
    }
  }

  /**
   * Whether {@code pin} matches {@code storedHash} ({@link #hash(String)}'s format), in constant
   * time. False for a null / malformed hash.
   */
  static boolean matches(String storedHash, String pin) {
    if (storedHash == null || pin == null || pin.isEmpty()) {
      return false;
    }
    var parts = storedHash.split("\\$");
    if (parts.length != 4 || !"pbkdf2-sha256".equals(parts[0])) {
      return false;
    }
    try {
      int iterations = Integer.parseInt(parts[1]);
      if (iterations < 1 || iterations > 10_000_000) {
        return false;
      }
      var salt = Base64.getDecoder().decode(parts[2]);
      var expected = Base64.getDecoder().decode(parts[3]);
      return java.security.MessageDigest.isEqual(derive(pin, salt, iterations), expected);
    } catch (IllegalArgumentException e) {
      return false;
    }
  }

  /** A hash no PIN matches: compare against it when the user is unknown (same time spent). */
  static String unknownUserHash() {
    return "pbkdf2-sha256$"
        + ITERATIONS
        + "$AAAAAAAAAAAAAAAAAAAAAA$"
        + Base64.getEncoder()
            .withoutPadding()
            .encodeToString("no-such-user-no-such-pin-0123456".getBytes(StandardCharsets.UTF_8));
  }
}
