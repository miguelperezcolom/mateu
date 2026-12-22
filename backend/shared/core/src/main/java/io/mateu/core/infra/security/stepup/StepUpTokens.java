package io.mateu.core.infra.security.stepup;

import io.mateu.core.infra.MateuSettings;
import io.mateu.core.infra.idempotency.IdempotencyKeys;
import io.mateu.core.infra.security.IdentityResolver;
import io.mateu.uidl.interfaces.HttpRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.util.Base64;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import lombok.extern.slf4j.Slf4j;

/**
 * The signed tokens of step-up authentication ({@code @StepUp}): the CHALLENGE the server answers a
 * protected action with, and the PROOF it issues once the user confirmed. Both are {@code
 * base64url(payload) "." base64url(HMAC-SHA256(secret, base64url(payload)))} and bound to the same
 * things — the caller (hashed, complete identity), the view, the action and the payload (the
 * request's component state and parameters, hashed: {@link IdempotencyKeys#fingerprint}).
 *
 * <p>The secret is {@value #SECRET_PROPERTY} ({@code MATEU_STEP_UP_SECRET}), else random per
 * process — fine for one instance; behind a load balancer every instance must share it.
 */
@Slf4j
public final class StepUpTokens {

  public static final String SECRET_PROPERTY = "mateu.step-up.secret";

  /** How long the user has to answer a challenge. */
  public static final long CHALLENGE_TTL_SECONDS = 300;

  private static final byte[] RANDOM_SECRET = new SecureRandom().generateSeed(32);
  private static volatile boolean warned;

  static Clock clock = Clock.systemUTC();

  private StepUpTokens() {}

  /** What a request is about: who asks, on which view, for which action, with which payload. */
  public record Binding(String caller, String view, String actionId, String payload) {

    /** The binding of {@code httpRequest} as it is now. */
    public static Binding of(HttpRequest httpRequest) {
      var rq = httpRequest.runActionRq();
      var fingerprint = IdempotencyKeys.fingerprint(httpRequest);
      return new Binding(
          callerHash(httpRequest),
          sha256(
              IdempotencyKeys.view(
                  rq != null ? rq.serverSideType() : null, rq != null ? rq.route() : null)),
          rq != null && rq.actionId() != null ? rq.actionId() : "",
          fingerprint != null ? fingerprint : "");
    }
  }

  /**
   * A challenge as the server issued it.
   *
   * @param roles the roles an approver must hold (one of), as {@code @StepUp(roles)} named them
   * @param permissions the permissions an approver must hold (one of)
   */
  public record Challenge(
      String method,
      long maxAgeSeconds,
      Binding binding,
      long expires,
      java.util.List<String> roles,
      java.util.List<String> permissions) {

    public Challenge {
      roles = roles == null ? java.util.List.of() : java.util.List.copyOf(roles);
      permissions = permissions == null ? java.util.List.of() : java.util.List.copyOf(permissions);
    }
  }

  /**
   * Who confirmed: the user id, the name their provider gave, whether it was another user than the
   * caller. Never the secret they typed.
   */
  public record Approver(String userId, String name, boolean override) {}

  /** A proof as the server issued it. */
  public record Proof(
      String method, Binding binding, long confirmedAt, long expires, Approver approver) {}

  public static String challenge(String method, long maxAgeSeconds, Binding binding) {
    return challenge(method, maxAgeSeconds, binding, java.util.List.of(), java.util.List.of());
  }

  /** A challenge whose approver must hold one of {@code roles} / {@code permissions}. */
  public static String challenge(
      String method,
      long maxAgeSeconds,
      Binding binding,
      java.util.List<String> roles,
      java.util.List<String> permissions) {
    return sign(
        String.join(
            "|",
            "v1",
            "c",
            encode(method),
            String.valueOf(maxAgeSeconds),
            binding.caller(),
            binding.view(),
            encode(binding.actionId()),
            binding.payload(),
            String.valueOf(now() + CHALLENGE_TTL_SECONDS),
            encode(String.join("\n", roles)),
            encode(String.join("\n", permissions))));
  }

  /** The challenge when well formed, signed here and not expired; null otherwise. */
  public static Challenge readChallenge(String token) {
    var parts = open(token, "c", 11);
    if (parts == null) {
      return null;
    }
    try {
      var challenge =
          new Challenge(
              decode(parts[2]),
              Long.parseLong(parts[3]),
              new Binding(parts[4], parts[5], decode(parts[6]), parts[7]),
              Long.parseLong(parts[8]),
              lines(decode(parts[9])),
              lines(decode(parts[10])));
      return challenge.expires() < now() ? null : challenge;
    } catch (NumberFormatException e) {
      return null;
    }
  }

  /** The proof that the caller confirmed just now, valid for the challenge's max age. */
  public static String proof(Challenge challenge) {
    return proof(challenge, new Approver("", "", false));
  }

  /** The proof that {@code approver} confirmed just now, valid for the challenge's max age. */
  public static String proof(Challenge challenge, Approver approver) {
    var confirmedAt = now();
    var binding = challenge.binding();
    return sign(
        String.join(
            "|",
            "v1",
            "p",
            encode(challenge.method()),
            binding.caller(),
            binding.view(),
            encode(binding.actionId()),
            binding.payload(),
            String.valueOf(confirmedAt),
            String.valueOf(confirmedAt + Math.max(1, challenge.maxAgeSeconds())),
            encode(approver.userId()),
            encode(approver.name()),
            approver.override() ? "o" : "s"));
  }

  /** The proof when well formed, signed here and not expired; null otherwise. */
  public static Proof readProof(String token) {
    var parts = open(token, "p", 12);
    if (parts == null) {
      return null;
    }
    try {
      var proof =
          new Proof(
              decode(parts[2]),
              new Binding(parts[3], parts[4], decode(parts[5]), parts[6]),
              Long.parseLong(parts[7]),
              Long.parseLong(parts[8]),
              new Approver(decode(parts[9]), decode(parts[10]), "o".equals(parts[11])));
      return proof.expires() < now() ? null : proof;
    } catch (NumberFormatException e) {
      return null;
    }
  }

  /** A short, stable id of a token (to remember it was used), never the token itself. */
  public static String idOf(String token) {
    return sha256("used|" + token);
  }

  /** A signed token of another kind (the OIDC verifier's state): {@code v1|kind|parts…}. */
  static String signed(String kind, String... parts) {
    return sign("v1|" + kind + "|" + String.join("|", parts));
  }

  /** The parts of a {@link #signed} token of {@code kind} with {@code size} parts in all. */
  static String[] opened(String token, String kind, int size) {
    return open(token, kind, size);
  }

  /** base64url(HMAC-SHA256(secret, purpose)): a value derived from the server's secret. */
  static String derived(String purpose) {
    return base64(hmac(purpose));
  }

  static long now() {
    return clock.instant().getEpochSecond();
  }

  private static String sign(String payload) {
    var body = base64(payload.getBytes(StandardCharsets.UTF_8));
    return body + "." + base64(hmac(body));
  }

  private static String[] open(String token, String kind, int size) {
    if (token == null || token.isBlank() || token.length() > 4096) {
      return null;
    }
    int dot = token.indexOf('.');
    if (dot <= 0 || dot != token.lastIndexOf('.')) {
      return null;
    }
    var body = token.substring(0, dot);
    try {
      // compared as TEXT, against the one spelling this server writes: Base64 decodes several
      // texts to the same bytes (unread bits of the last character, "=" padding), and a proof is
      // remembered as used by its text — each other spelling of a used proof was accepted again
      if (!MessageDigest.isEqual(
          token.substring(dot + 1).getBytes(StandardCharsets.UTF_8),
          base64(hmac(body)).getBytes(StandardCharsets.UTF_8))) {
        return null;
      }
      var parts =
          new String(Base64.getUrlDecoder().decode(body), StandardCharsets.UTF_8).split("\\|", -1);
      return parts.length == size && "v1".equals(parts[0]) && kind.equals(parts[1]) ? parts : null;
    } catch (IllegalArgumentException malformed) {
      return null;
    }
  }

  static String callerHash(HttpRequest httpRequest) {
    return sha256(IdempotencyKeys.caller(IdentityResolver.resolve(httpRequest)));
  }

  private static byte[] hmac(String body) {
    try {
      var mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(secret(), "HmacSHA256"));
      return mac.doFinal(body.getBytes(StandardCharsets.UTF_8));
    } catch (java.security.GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  private static byte[] secret() {
    var configured = MateuSettings.get(SECRET_PROPERTY);
    if (configured != null && !configured.isBlank()) {
      return configured.getBytes(StandardCharsets.UTF_8);
    }
    if (!warned) {
      warned = true;
      log.warn(
          "{} is not set: step-up proofs are signed with a random key of this process (fine for"
              + " one instance; every instance behind a load balancer must share one)",
          SECRET_PROPERTY);
    }
    return RANDOM_SECRET;
  }

  static String sha256(String text) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch (java.security.NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private static String base64(byte[] bytes) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  private static String encode(String value) {
    return base64((value == null ? "" : value).getBytes(StandardCharsets.UTF_8));
  }

  private static java.util.List<String> lines(String value) {
    return value.isEmpty() ? java.util.List.of() : java.util.List.of(value.split("\n", -1));
  }

  private static String decode(String value) {
    return new String(Base64.getUrlDecoder().decode(value), StandardCharsets.UTF_8);
  }
}
