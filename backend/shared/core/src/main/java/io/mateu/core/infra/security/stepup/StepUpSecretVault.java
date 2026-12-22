package io.mateu.core.infra.security.stepup;

import io.mateu.uidl.security.InMemoryStepUpSecretRepository;
import io.mateu.uidl.security.StepUpSecretRepository;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import lombok.extern.slf4j.Slf4j;

/**
 * The per-user TOTP secrets, ENCRYPTED AT REST in the app's {@link StepUpSecretRepository}:
 * AES-256-GCM, a random 96-bit nonce per value, the repository key as associated data (a value
 * copied under another user's key does not decrypt). The key is SHA-256 of {@value
 * StepUpSettings#SECRET_STORE_KEY}; with the demo {@link InMemoryStepUpSecretRepository} and no key
 * set, a random key of the process.
 *
 * <p>Keys: {@code totp:<user>} (confirmed) and {@code totp-pending:<user>} (an enrolment waiting
 * for its first code, with when it started: it expires after {@value #PENDING_TTL_SECONDS}
 * seconds). User ids are lower-cased and trimmed.
 */
@Slf4j
final class StepUpSecretVault {

  static final long PENDING_TTL_SECONDS = 600;
  private static final byte[] RANDOM_KEY = new SecureRandom().generateSeed(32);
  private static final SecureRandom RANDOM = new SecureRandom();

  private final StepUpSecretRepository repository;

  StepUpSecretVault(StepUpSecretRepository repository) {
    this.repository = repository;
  }

  /** Whether the vault can encrypt: a key is set, or the repository is the in-memory demo one. */
  boolean usable() {
    return key() != null;
  }

  /** The user's confirmed secret (Base32), or null. */
  String confirmed(String userId) {
    return read("totp:" + normal(userId));
  }

  /** The secret of the user's enrolment in progress (not expired), or null. */
  String pending(String userId) {
    var value = read("totp-pending:" + normal(userId));
    if (value == null) {
      return null;
    }
    var bar = value.indexOf('|');
    try {
      var since = Long.parseLong(value.substring(0, bar));
      if (since + PENDING_TTL_SECONDS < StepUpTokens.now()) {
        repository.delete("totp-pending:" + normal(userId));
        return null;
      }
      return value.substring(bar + 1);
    } catch (RuntimeException malformed) {
      return null;
    }
  }

  /** Starts an enrolment: a fresh secret, kept as pending. */
  String startEnrolment(String userId) {
    var secret = Totp.newSecret();
    write("totp-pending:" + normal(userId), StepUpTokens.now() + "|" + secret);
    return secret;
  }

  /** The first code matched: the pending secret becomes the user's. */
  void confirm(String userId, String secret) {
    write("totp:" + normal(userId), secret);
    repository.delete("totp-pending:" + normal(userId));
  }

  static String normal(String userId) {
    return userId == null ? "" : userId.trim().toLowerCase(java.util.Locale.ROOT);
  }

  private String read(String key) {
    var stored = repository.load(key);
    if (stored == null || stored.isBlank()) {
      return null;
    }
    var k = key();
    if (k == null) {
      return null;
    }
    try {
      var bytes = Base64.getDecoder().decode(stored);
      var buffer = ByteBuffer.wrap(bytes);
      if (buffer.get() != 1) {
        return null;
      }
      var nonce = new byte[12];
      buffer.get(nonce);
      var sealed = new byte[buffer.remaining()];
      buffer.get(sealed);
      var cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(
          Cipher.DECRYPT_MODE, new SecretKeySpec(k, "AES"), new GCMParameterSpec(128, nonce));
      cipher.updateAAD(key.getBytes(StandardCharsets.UTF_8));
      return new String(cipher.doFinal(sealed), StandardCharsets.UTF_8);
    } catch (GeneralSecurityException | RuntimeException e) {
      // tampered, another key, or another user's value: as if none (never logs the value)
      log.warn(
          "A step-up secret could not be decrypted (wrong {} or tampered value)",
          StepUpSettings.SECRET_STORE_KEY);
      return null;
    }
  }

  private void write(String key, String plain) {
    var k = key();
    if (k == null) {
      throw new IllegalStateException(StepUpSettings.SECRET_STORE_KEY + " is not set");
    }
    try {
      var nonce = new byte[12];
      RANDOM.nextBytes(nonce);
      var cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(
          Cipher.ENCRYPT_MODE, new SecretKeySpec(k, "AES"), new GCMParameterSpec(128, nonce));
      cipher.updateAAD(key.getBytes(StandardCharsets.UTF_8));
      var sealed = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
      var out = ByteBuffer.allocate(1 + nonce.length + sealed.length);
      out.put((byte) 1).put(nonce).put(sealed);
      repository.save(key, Base64.getEncoder().encodeToString(out.array()));
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  private byte[] key() {
    var configured = StepUpSettings.get(StepUpSettings.SECRET_STORE_KEY);
    if (configured != null && !configured.isBlank()) {
      try {
        return MessageDigest.getInstance("SHA-256")
            .digest(configured.getBytes(StandardCharsets.UTF_8));
      } catch (GeneralSecurityException e) {
        throw new IllegalStateException(e);
      }
    }
    return repository instanceof InMemoryStepUpSecretRepository ? RANDOM_KEY : null;
  }
}
