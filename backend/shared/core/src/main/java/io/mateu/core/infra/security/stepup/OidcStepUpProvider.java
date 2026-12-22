package io.mateu.core.infra.security.stepup;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.StepUpInput;
import io.mateu.uidl.security.StepUpProvider;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;

/**
 * Step-up delegated to the IDENTITY PROVIDER ({@value #METHOD}): the user re-authenticates at the
 * IdP — an OpenID Connect authorization request with {@code max_age} (default 0: sign in again now)
 * and {@code acr_values} (the IdP's level that demands a second factor) — in a popup the renderer
 * opens; the callback hands the authorization response back, and Mateu redeems the code itself and
 * checks the ID token before issuing the step-up proof.
 *
 * <p>What is checked: the {@code state} was issued here for this caller (signed, five minutes); the
 * code is redeemed at the token endpoint with PKCE (S256) and the client's credentials; the ID
 * token's {@code iss}, {@code aud} / {@code azp}, {@code exp}, {@code nonce} (derived from the
 * state), {@code auth_time} (not before the request, with {@code max_age}), {@code acr} (one of the
 * configured values) and the user claim (the caller's name). The ID token comes straight from the
 * token endpoint over TLS, which OIDC Core §3.1.3.7 accepts in place of checking its signature;
 * Mateu refuses a token endpoint that is not {@code https} (but on localhost).
 *
 * <p>Settings ({@code mateu.step-up.oidc.*}): {@code issuer}, {@code client-id}, {@code
 * redirect-uri} (any page of the app — the renderer, loaded in the popup, posts the answer back and
 * closes it), and optionally {@code client-secret}, {@code acr-values}, {@code max-age}, {@code
 * username-claim} (default {@code preferred_username}), {@code authorization-endpoint} / {@code
 * token-endpoint} (default: the issuer's discovery document).
 *
 * <p>For the CURRENT user only: a supervisor override is {@code supervisor-totp} (see its doc).
 */
@Slf4j
public final class OidcStepUpProvider implements StepUpProvider {

  public static final String METHOD = "oidc";
  static final String PREFIX = "mateu.step-up.oidc.";

  /** Every state this verifier issues starts with it: how a renderer spots its own callback. */
  public static final String STATE_PREFIX = "msu.";

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final long CLOCK_SKEW_SECONDS = 30;

  private final HttpClient http =
      HttpClient.newBuilder()
          .connectTimeout(Duration.ofSeconds(10))
          .followRedirects(HttpClient.Redirect.NEVER)
          .build();
  private volatile Map<String, String> discovered;

  /** Whether the settings name an issuer, a client and a redirect URI. */
  public static boolean configured() {
    return setting("issuer") != null
        && setting("client-id") != null
        && setting("redirect-uri") != null;
  }

  @Override
  public String method() {
    return METHOD;
  }

  @Override
  public StepUpInput input() {
    return StepUpInput.redirect;
  }

  @Override
  public String redirectUrl(CallerIdentity caller, HttpRequest httpRequest) {
    var endpoint = endpoint("authorization-endpoint", "authorization_endpoint");
    if (endpoint == null) {
      return null;
    }
    var id = new byte[16];
    new SecureRandom().nextBytes(id);
    var stateId = Base64.getUrlEncoder().withoutPadding().encodeToString(id);
    var state =
        STATE_PREFIX
            + StepUpTokens.signed(
                "o",
                stateId,
                StepUpTokens.callerHash(httpRequest),
                String.valueOf(StepUpTokens.now()));
    var parameters = new LinkedHashMap<String, String>();
    parameters.put("response_type", "code");
    parameters.put("client_id", setting("client-id"));
    parameters.put("redirect_uri", setting("redirect-uri"));
    parameters.put("scope", "openid");
    parameters.put("state", state);
    parameters.put("nonce", nonce(stateId));
    parameters.put("code_challenge", challenge(verifier(stateId)));
    parameters.put("code_challenge_method", "S256");
    parameters.put("max_age", String.valueOf(maxAge()));
    if (maxAge() == 0) {
      parameters.put("prompt", "login");
    }
    var acr = setting("acr-values");
    if (acr != null) {
      parameters.put("acr_values", acr);
    }
    if (caller.name() != null) {
      parameters.put("login_hint", caller.name());
    }
    var query = new StringBuilder();
    parameters.forEach(
        (k, v) -> query.append(query.isEmpty() ? "" : "&").append(k).append('=').append(enc(v)));
    return endpoint + (endpoint.contains("?") ? "&" : "?") + query;
  }

  /**
   * {@code response}: the callback's query string ({@code code=…&state=…}) as the renderer got it
   * in the popup.
   */
  @Override
  public boolean verify(String response, CallerIdentity caller, HttpRequest httpRequest) {
    var answer = query(response);
    var state = answer.get("state");
    var code = answer.get("code");
    if (state == null || code == null || !state.startsWith(STATE_PREFIX)) {
      return false;
    }
    var parts = StepUpTokens.opened(state.substring(STATE_PREFIX.length()), "o", 5);
    if (parts == null) {
      return false;
    }
    long issuedAt;
    try {
      issuedAt = Long.parseLong(parts[4]);
    } catch (NumberFormatException e) {
      return false;
    }
    if (issuedAt + StepUpTokens.CHALLENGE_TTL_SECONDS < StepUpTokens.now()
        || !MessageDigest.isEqual(
            parts[3].getBytes(StandardCharsets.UTF_8),
            StepUpTokens.callerHash(httpRequest).getBytes(StandardCharsets.UTF_8))) {
      return false;
    }
    var claims = redeem(code, parts[2]);
    return claims != null && accepts(claims, parts[2], issuedAt, caller);
  }

  /** The ID token's claims, from the token endpoint; null when the code is not redeemed. */
  private JsonNode redeem(String code, String stateId) {
    var endpoint = endpoint("token-endpoint", "token_endpoint");
    if (endpoint == null || !secureEnough(endpoint)) {
      log.error("The OIDC step-up token endpoint is missing or not https: {}", endpoint);
      return null;
    }
    var form = new LinkedHashMap<String, String>();
    form.put("grant_type", "authorization_code");
    form.put("code", code);
    form.put("redirect_uri", setting("redirect-uri"));
    form.put("client_id", setting("client-id"));
    form.put("code_verifier", verifier(stateId));
    var body = new StringBuilder();
    form.forEach(
        (k, v) -> body.append(body.isEmpty() ? "" : "&").append(k).append('=').append(enc(v)));
    var request =
        java.net.http.HttpRequest.newBuilder(URI.create(endpoint))
            .timeout(Duration.ofSeconds(10))
            .header("Content-Type", "application/x-www-form-urlencoded")
            .header("Accept", "application/json");
    var secret = setting("client-secret");
    if (secret != null) {
      request.header(
          "Authorization",
          "Basic "
              + Base64.getEncoder()
                  .encodeToString(
                      (enc(setting("client-id")) + ":" + enc(secret))
                          .getBytes(StandardCharsets.UTF_8)));
    }
    try {
      var answer =
          http.send(
              request.POST(BodyPublishers.ofString(body.toString())).build(),
              BodyHandlers.ofString());
      if (answer.statusCode() != 200) {
        // never the body: it may echo the code
        log.info(
            "OIDC step-up: the token endpoint refused the code (HTTP {})", answer.statusCode());
        return null;
      }
      var idToken = JSON.readTree(answer.body()).path("id_token").asText(null);
      if (idToken == null || idToken.split("\\.").length < 2) {
        return null;
      }
      return JSON.readTree(Base64.getUrlDecoder().decode(idToken.split("\\.")[1]));
    } catch (java.io.IOException | IllegalArgumentException e) {
      log.info("OIDC step-up: the code could not be redeemed: {}", e.getClass().getSimpleName());
      return null;
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return null;
    }
  }

  /** The claims prove a fresh re-authentication, at the required level, by the caller. */
  boolean accepts(JsonNode claims, String stateId, long issuedAt, CallerIdentity caller) {
    var now = StepUpTokens.now();
    var clientId = setting("client-id");
    if (!setting("issuer").equals(claims.path("iss").asText(null))) {
      return refused("iss");
    }
    var aud = claims.path("aud");
    var audiences = new java.util.ArrayList<String>();
    if (aud.isArray()) {
      aud.forEach(a -> audiences.add(a.asText()));
    } else if (aud.isTextual()) {
      audiences.add(aud.asText());
    }
    if (!audiences.contains(clientId)
        || (claims.hasNonNull("azp") && !clientId.equals(claims.path("azp").asText()))) {
      return refused("aud");
    }
    if (claims.path("exp").asLong(0) + CLOCK_SKEW_SECONDS < now) {
      return refused("exp");
    }
    if (!MessageDigest.isEqual(
        nonce(stateId).getBytes(StandardCharsets.UTF_8),
        claims.path("nonce").asText("").getBytes(StandardCharsets.UTF_8))) {
      return refused("nonce");
    }
    var authTime = claims.path("auth_time").asLong(-1);
    if (authTime < 0 || authTime + CLOCK_SKEW_SECONDS < issuedAt - maxAge()) {
      return refused("auth_time");
    }
    var acr = setting("acr-values");
    if (acr != null && !List.of(acr.trim().split("\\s+")).contains(claims.path("acr").asText(""))) {
      return refused("acr");
    }
    var claim = setting("username-claim");
    var user = claims.path(claim == null ? "preferred_username" : claim).asText(null);
    if (user == null
        || caller.name() == null
        || !user.trim()
            .toLowerCase(Locale.ROOT)
            .equals(caller.name().trim().toLowerCase(Locale.ROOT))) {
      return refused("user");
    }
    return true;
  }

  private static boolean refused(String claim) {
    log.info("OIDC step-up refused: the ID token's {} does not match", claim);
    return false;
  }

  private String endpoint(String key, String discoveryName) {
    var explicit = setting(key);
    if (explicit != null) {
      return explicit;
    }
    var known = discovered;
    if (known == null) {
      known = discover();
    }
    return known.get(discoveryName);
  }

  private synchronized Map<String, String> discover() {
    if (discovered != null) {
      return discovered;
    }
    var issuer = setting("issuer");
    var url = issuer.replaceAll("/+$", "") + "/.well-known/openid-configuration";
    if (!secureEnough(url)) {
      log.error("OIDC step-up: the issuer {} is not https", issuer);
      return Map.of();
    }
    try {
      var answer =
          http.send(
              java.net.http.HttpRequest.newBuilder(URI.create(url))
                  .timeout(Duration.ofSeconds(10))
                  .GET()
                  .build(),
              BodyHandlers.ofString());
      var doc = JSON.readTree(answer.body());
      var found = new HashMap<String, String>();
      found.put("authorization_endpoint", doc.path("authorization_endpoint").asText(null));
      found.put("token_endpoint", doc.path("token_endpoint").asText(null));
      if (!issuer.equals(doc.path("issuer").asText(null))) {
        log.error("OIDC step-up: the discovery document of {} names another issuer", issuer);
        return Map.of();
      }
      discovered = found;
      return found;
    } catch (java.io.IOException | IllegalArgumentException e) {
      log.error("OIDC step-up: no discovery document at {}: {}", url, e.toString());
      return Map.of();
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return Map.of();
    }
  }

  static boolean secureEnough(String url) {
    try {
      var uri = URI.create(url);
      var host = uri.getHost() == null ? "" : uri.getHost();
      return "https".equalsIgnoreCase(uri.getScheme())
          || host.equals("localhost")
          || host.equals("127.0.0.1")
          || host.equals("[::1]");
    } catch (IllegalArgumentException e) {
      return false;
    }
  }

  static long maxAge() {
    return Math.max(0, StepUpSettings.integer(PREFIX + "max-age", 0));
  }

  static String nonce(String stateId) {
    return StepUpTokens.derived("oidc-nonce|" + stateId);
  }

  static String verifier(String stateId) {
    // 43 base64url characters: the shortest PKCE code verifier allowed, derived — nothing stored
    return StepUpTokens.derived("oidc-pkce|" + stateId);
  }

  static String challenge(String verifier) {
    try {
      return Base64.getUrlEncoder()
          .withoutPadding()
          .encodeToString(
              MessageDigest.getInstance("SHA-256")
                  .digest(verifier.getBytes(StandardCharsets.US_ASCII)));
    } catch (java.security.NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  static String setting(String key) {
    return StepUpSettings.get(PREFIX + key);
  }

  private static Map<String, String> query(String text) {
    var out = new HashMap<String, String>();
    if (text == null) {
      return out;
    }
    var q = text.startsWith("?") ? text.substring(1) : text;
    for (var pair : q.split("&")) {
      int eq = pair.indexOf('=');
      if (eq > 0) {
        try {
          out.put(
              URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8),
              URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8));
        } catch (IllegalArgumentException malformed) {
          // ignored
        }
      }
    }
    return out;
  }

  private static String enc(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8);
  }
}
