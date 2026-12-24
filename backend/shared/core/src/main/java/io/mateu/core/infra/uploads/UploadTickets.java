package io.mateu.core.infra.uploads;

import io.mateu.core.infra.MateuSettings;
import io.mateu.core.infra.security.IdentityResolver;
import io.mateu.uidl.interfaces.HttpRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.TreeSet;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import lombok.extern.slf4j.Slf4j;

/**
 * The signed ticket an upload field carries ({@code uploadTicket} attribute): what the upload
 * endpoint accepts a file for. Issued only for a field the caller was SHOWN editable, so the
 * endpoint needs no view to instantiate: the ticket says which store, which limits, which caller
 * and until when.
 *
 * <p>Format (design/uploads/file-uploads-contract.md §3): {@code base64url(payload) "."
 * base64url(HMAC-SHA256(secret, base64url(payload)))}, payload {@code
 * v1|storage|fieldId|maxBytes|accept|multiple|callerHash|expires}. The secret is {@value
 * #SECRET_PROPERTY} ({@code MATEU_UPLOADS_SECRET}), else random per process — which is fine for one
 * instance; behind a load balancer every instance must share it.
 */
@Slf4j
public final class UploadTickets {

  /** The setting holding the HMAC secret shared by every instance. */
  public static final String SECRET_PROPERTY = "mateu.uploads.secret";

  /** How long a ticket stays valid: a working day, like the issued action ids. */
  public static final long TTL_SECONDS = 8 * 3600;

  private static final byte[] RANDOM_SECRET = randomSecret();
  private static volatile boolean warned;

  static Clock clock = Clock.systemUTC();

  private UploadTickets() {}

  /** The setting capping the files one ticket of a MULTIPLE upload field may send. */
  public static final String MAX_FILES_PROPERTY = "mateu.uploads.max-files-per-ticket";

  /** Files a ticket of a multiple field may send by default. */
  public static final int DEFAULT_MAX_FILES = 100;

  /** Files a ticket of a SINGLE-file field may send: the file and a few replacements of it. */
  public static final int SINGLE_FILE_USES = 10;

  /** Tickets seen, by the hash of the ticket: how many files each has sent. Bounded LRU. */
  private static final java.util.Map<String, int[]> USES =
      java.util.Collections.synchronizedMap(
          new java.util.LinkedHashMap<>(64, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(java.util.Map.Entry<String, int[]> eldest) {
              return size() > 10_000;
            }
          });

  /**
   * Counts one file against {@code ticket}: false once it sent its share — a single-file field's
   * ticket allows {@value #SINGLE_FILE_USES} (the file and its replacements before the form is
   * saved), a multiple field's {@value #MAX_FILES_PROPERTY} (default {@value #DEFAULT_MAX_FILES}).
   * A ticket is valid for hours and an anonymous one is the same for every anonymous caller:
   * without a count it allowed unlimited storage use (GA review S11).
   */
  public static boolean consume(String ticket, Ticket granted) {
    var cap = granted.multiple() ? maxFiles() : Math.min(SINGLE_FILE_USES, maxFiles());
    var key = base64(hmac("uses|" + ticket));
    synchronized (USES) {
      var count = USES.computeIfAbsent(key, k -> new int[1]);
      if (count[0] >= cap) {
        return false;
      }
      count[0]++;
      return true;
    }
  }

  private static int maxFiles() {
    try {
      var value = io.mateu.core.infra.MateuSettings.get(MAX_FILES_PROPERTY);
      if (value != null && !value.isBlank() && Integer.parseInt(value.trim()) > 0) {
        return Integer.parseInt(value.trim());
      }
    } catch (RuntimeException e) {
      // unreadable: the default
    }
    return DEFAULT_MAX_FILES;
  }

  /** Forgets every count (tests). */
  static void clearUses() {
    USES.clear();
  }

  /** What a ticket grants. */
  public record Ticket(
      String storage,
      String fieldId,
      long maxBytes,
      String accept,
      boolean multiple,
      String callerHash,
      long expiresEpochSeconds) {}

  /** A ticket for {@code fieldId}, bound to the caller of {@code httpRequest}. */
  public static String issue(
      String storage,
      String fieldId,
      long maxBytes,
      String accept,
      boolean multiple,
      HttpRequest rq) {
    var payload =
        String.join(
            "|",
            "v1",
            encode(storage),
            encode(fieldId),
            String.valueOf(maxBytes),
            encode(accept),
            multiple ? "1" : "0",
            callerHash(rq),
            String.valueOf(clock.instant().getEpochSecond() + TTL_SECONDS));
    var body = base64(payload.getBytes(StandardCharsets.UTF_8));
    return body + "." + base64(hmac(body));
  }

  /**
   * The ticket, when it is well formed, signed by this server, not expired and issued to the caller
   * of {@code httpRequest}; null otherwise (the endpoint answers 403 without saying which).
   */
  public static Ticket verify(String ticket, HttpRequest httpRequest) {
    if (ticket == null || ticket.isBlank()) {
      return null;
    }
    int dot = ticket.indexOf('.');
    if (dot <= 0 || dot != ticket.lastIndexOf('.')) {
      return null;
    }
    var body = ticket.substring(0, dot);
    // the signature is compared as TEXT, against the one spelling this server writes: Base64
    // decodes several texts to the same bytes (unread bits of the last character, "=" padding),
    // and a ticket's share of files is counted by its text — each other spelling had its own
    if (!MessageDigest.isEqual(
        ticket.substring(dot + 1).getBytes(StandardCharsets.UTF_8),
        base64(hmac(body)).getBytes(StandardCharsets.UTF_8))) {
      return null;
    }
    String payload;
    try {
      payload = new String(Base64.getUrlDecoder().decode(body), StandardCharsets.UTF_8);
    } catch (IllegalArgumentException malformed) {
      return null;
    }
    var parts = payload.split("\\|", -1);
    if (parts.length != 8 || !"v1".equals(parts[0])) {
      return null;
    }
    try {
      var parsed =
          new Ticket(
              decode(parts[1]),
              decode(parts[2]),
              Long.parseLong(parts[3]),
              decode(parts[4]),
              "1".equals(parts[5]),
              parts[6],
              Long.parseLong(parts[7]));
      if (parsed.expiresEpochSeconds() < clock.instant().getEpochSecond()) {
        return null;
      }
      if (!parsed.callerHash().equals(callerHash(httpRequest))) {
        return null;
      }
      return parsed;
    } catch (NumberFormatException malformed) {
      return null;
    }
  }

  /**
   * What a page fixed for a list it embeds (ScopeSeals): its type, where it embeds it, the values.
   */
  public record Seal(
      String islandType,
      String origin,
      java.util.Map<String, Object> scope,
      String callerHash,
      long expiresEpochSeconds) {}

  // A seal is signed for its own purpose: a ticket never passes for a seal, nor a seal for a
  // ticket.
  private static final String SEAL_VERSION = "s1";

  /** A seal with a seventh part: the values its caller may not read, encrypted. */
  private static final String SEAL_VERSION_HIDING = "s2";

  /** In an opened seal's scope: the names that came encrypted, so the next seal hides them too. */
  public static final String HIDDEN = "_hidden";

  private static final java.security.SecureRandom NONCES = new java.security.SecureRandom();
  private static final String SEAL_PURPOSE = "seal|";
  private static final com.fasterxml.jackson.databind.ObjectMapper SEAL_JSON =
      new com.fasterxml.jackson.databind.ObjectMapper()
          .configure(
              com.fasterxml.jackson.databind.SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS, true);

  /**
   * The seal of what a page fixes for a list it embeds: signed with the tickets' secret, bound to
   * the list's type, where the page embeds it, the caller and {@link #TTL_SECONDS}.
   */
  public static String issueSeal(
      String islandType, String origin, java.util.Map<String, Object> scope, HttpRequest rq) {
    return issueSeal(islandType, origin, scope, java.util.Set.of(), rq);
  }

  /**
   * As {@link #issueSeal(String, String, java.util.Map, HttpRequest)}, for a scope of which the
   * caller may not read {@code hidden}: a seal travels through the browser, so these go encrypted.
   */
  public static String issueSeal(
      String islandType,
      String origin,
      java.util.Map<String, Object> scope,
      java.util.Set<String> hidden,
      HttpRequest rq) {
    String values;
    String hiddenValues = null;
    try {
      var open = new java.util.TreeMap<>(scope);
      var hiding = new java.util.TreeMap<String, Object>();
      var names = new java.util.HashSet<>(hidden);
      if (open.remove(HIDDEN) instanceof java.util.Collection<?> before) {
        before.forEach(name -> names.add(String.valueOf(name)));
      }
      for (var name : names) {
        if (open.containsKey(name)) {
          hiding.put(name, open.remove(name));
        }
      }
      values = SEAL_JSON.writeValueAsString(open);
      if (!hiding.isEmpty()) {
        hiddenValues = SEAL_JSON.writeValueAsString(hiding);
      }
    } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
      throw new IllegalStateException(e);
    }
    var payload =
        String.join(
            "|",
            hiddenValues == null ? SEAL_VERSION : SEAL_VERSION_HIDING,
            encode(islandType),
            encode(origin),
            encode(values),
            callerHash(rq),
            String.valueOf(clock.instant().getEpochSecond() + TTL_SECONDS));
    if (hiddenValues != null) {
      payload += "|" + conceal(hiddenValues, payload);
    }
    var body = base64(payload.getBytes(StandardCharsets.UTF_8));
    return body + "." + base64(hmac(SEAL_PURPOSE + body));
  }

  /**
   * AES-GCM with a nonce of its own, under a key derived from the secret for nothing else. {@code
   * about} is the rest of the seal (list, place, readable values, caller, expiry): the values open
   * with it and with no other.
   */
  private static String conceal(String values, String about) {
    var nonce = new byte[12];
    NONCES.nextBytes(nonce);
    var hidden = cipher(Cipher.ENCRYPT_MODE, nonce, about, padded(values));
    var out = java.util.Arrays.copyOf(nonce, nonce.length + hidden.length);
    System.arraycopy(hidden, 0, out, nonce.length, hidden.length);
    return base64(out);
  }

  private static String reveal(String concealed, String about) {
    var bytes = Base64.getUrlDecoder().decode(concealed);
    if (bytes.length < 12) {
      throw new IllegalArgumentException("not a seal's values");
    }
    var nonce = java.util.Arrays.copyOf(bytes, 12);
    var hidden = java.util.Arrays.copyOfRange(bytes, 12, bytes.length);
    return new String(cipher(Cipher.DECRYPT_MODE, nonce, about, hidden), StandardCharsets.UTF_8);
  }

  /**
   * Filled up with blanks, which JSON ignores, to the next block: what is encrypted keeps its
   * length, and a yes or a no would be told by it.
   */
  private static byte[] padded(String values) {
    var bytes = values.getBytes(StandardCharsets.UTF_8);
    var out = java.util.Arrays.copyOf(bytes, (bytes.length / 256 + 1) * 256);
    java.util.Arrays.fill(out, bytes.length, out.length, (byte) ' ');
    return out;
  }

  private static byte[] cipher(int mode, byte[] nonce, String about, byte[] bytes) {
    try {
      var cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(
          mode,
          new SecretKeySpec(hmac("seal-key|"), "AES"),
          new javax.crypto.spec.GCMParameterSpec(128, nonce));
      cipher.updateAAD(about.getBytes(StandardCharsets.UTF_8));
      return cipher.doFinal(bytes);
    } catch (java.security.GeneralSecurityException e) {
      throw new IllegalArgumentException("not a seal's values", e);
    }
  }

  /**
   * What the seal fixes, when it is well formed, signed by this server, not expired and issued to
   * the caller of {@code httpRequest}; null otherwise.
   */
  public static Seal openSeal(String seal, HttpRequest httpRequest) {
    var read = readSeal(seal, httpRequest);
    return read == null || hasExpired(read) ? null : read;
  }

  /**
   * What a seal fixed until it expired, when it is well formed, signed by this server and issued to
   * the caller; null when it still holds, or is none of ours. Only to say so: it fixes nothing now.
   */
  public static Seal expiredSeal(String seal, HttpRequest httpRequest) {
    var read = readSeal(seal, httpRequest);
    return read != null && hasExpired(read) ? read : null;
  }

  private static boolean hasExpired(Seal seal) {
    return seal.expiresEpochSeconds() <= clock.instant().getEpochSecond();
  }

  @SuppressWarnings("unchecked")
  private static Seal readSeal(String seal, HttpRequest httpRequest) {
    if (seal == null || seal.isBlank()) {
      return null;
    }
    int dot = seal.indexOf('.');
    if (dot <= 0 || dot != seal.lastIndexOf('.')) {
      return null;
    }
    var body = seal.substring(0, dot);
    if (!MessageDigest.isEqual(
        seal.substring(dot + 1).getBytes(StandardCharsets.UTF_8),
        base64(hmac(SEAL_PURPOSE + body)).getBytes(StandardCharsets.UTF_8))) {
      return null;
    }
    try {
      var parts =
          new String(Base64.getUrlDecoder().decode(body), StandardCharsets.UTF_8).split("\\|", -1);
      var hides = SEAL_VERSION_HIDING.equals(parts[0]);
      if (parts.length != (hides ? 7 : 6) || !(hides || SEAL_VERSION.equals(parts[0]))) {
        return null;
      }
      var expires = Long.parseLong(parts[5]);
      if (!MessageDigest.isEqual(
          parts[4].getBytes(StandardCharsets.UTF_8),
          callerHash(httpRequest).getBytes(StandardCharsets.UTF_8))) {
        return null;
      }
      var scope = SEAL_JSON.readValue(decode(parts[3]), java.util.Map.class);
      if (hides) {
        var hidden =
            SEAL_JSON.readValue(
                reveal(parts[6], String.join("|", List.of(parts).subList(0, 6))),
                java.util.Map.class);
        scope.putAll(hidden);
        scope.put(HIDDEN, List.copyOf(hidden.keySet()));
      }
      return new Seal(decode(parts[1]), decode(parts[2]), scope, parts[4], expires);
    } catch (IllegalArgumentException | com.fasterxml.jackson.core.JsonProcessingException e) {
      return null;
    }
  }

  /**
   * The caller as the host framework authenticated it — name and every grant — hashed: the same
   * user with another role is another caller, and the ticket never carries the identity itself.
   */
  static String callerHash(HttpRequest httpRequest) {
    var identity = IdentityResolver.resolve(httpRequest);
    var caller =
        String.join(
            "\u0001",
            String.valueOf(identity.name()),
            sorted(identity.roles()),
            sorted(identity.groups()),
            sorted(identity.scopes()),
            sorted(identity.permissions()));
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(caller.getBytes(StandardCharsets.UTF_8)));
    } catch (java.security.NoSuchAlgorithmException impossible) {
      throw new IllegalStateException(impossible);
    }
  }

  private static String sorted(List<String> values) {
    return values == null ? "" : String.join(",", new TreeSet<>(values));
  }

  private static byte[] hmac(String body) {
    try {
      var mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(secret(), "HmacSHA256"));
      return mac.doFinal(body.getBytes(StandardCharsets.UTF_8));
    } catch (java.security.GeneralSecurityException impossible) {
      throw new IllegalStateException(impossible);
    }
  }

  private static byte[] secret() {
    var configured = MateuSettings.get(SECRET_PROPERTY);
    if (configured != null && !configured.isBlank()) {
      return configured.getBytes(StandardCharsets.UTF_8);
    }
    if (!warned) {
      warned = true;
      log.info(
          "Upload tickets are signed with a per-process secret: set {} (MATEU_UPLOADS_SECRET) when"
              + " the app runs on more than one instance",
          SECRET_PROPERTY);
    }
    return RANDOM_SECRET;
  }

  private static byte[] randomSecret() {
    var bytes = new byte[32];
    new SecureRandom().nextBytes(bytes);
    return bytes;
  }

  private static String base64(byte[] bytes) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  static String encode(String text) {
    return java.net.URLEncoder.encode(text == null ? "" : text, StandardCharsets.UTF_8)
        .replace("+", "%20");
  }

  static String decode(String text) {
    return java.net.URLDecoder.decode(text.replace("+", "%2B"), StandardCharsets.UTF_8);
  }
}
