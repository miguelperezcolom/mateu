package io.mateu.core.infra.security.bff;

import com.fasterxml.jackson.databind.JsonNode;
import io.mateu.core.infra.WireMapper;
import io.mateu.core.infra.security.SignInProviders.BffProvider;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;

/**
 * {@link BffIdentityProvider} over HTTP: the discovery document (cached for an hour), the token
 * endpoint with {@code client_secret_basic}, and RFC 7009 revocation when the provider has it.
 */
@Slf4j
public final class HttpBffIdentityProvider implements BffIdentityProvider {

  private static final Duration TIMEOUT = Duration.ofSeconds(10);
  private static final long DISCOVERY_TTL_MS = 60 * 60 * 1000L;

  private final HttpClient http =
      HttpClient.newBuilder()
          .connectTimeout(TIMEOUT)
          .followRedirects(HttpClient.Redirect.NEVER)
          .build();

  private record Cached(Discovery discovery, long at) {}

  private final Map<String, Cached> discoveries = new ConcurrentHashMap<>();

  @Override
  public Discovery discover(String issuer) {
    var cached = discoveries.get(issuer);
    if (cached != null && System.currentTimeMillis() - cached.at() < DISCOVERY_TTL_MS) {
      return cached.discovery();
    }
    var trimmed = BffAuthEndpoint.withoutTrailingSlashes(issuer);
    var json = get(trimmed + "/.well-known/openid-configuration");
    var discovery =
        new Discovery(
            text(json, "issuer"),
            text(json, "authorization_endpoint"),
            text(json, "token_endpoint"),
            text(json, "end_session_endpoint"),
            text(json, "revocation_endpoint"));
    if (discovery.authorizationEndpoint() == null || discovery.tokenEndpoint() == null) {
      throw new Failure("discovery", "the discovery document of " + issuer + " lacks endpoints");
    }
    if (discovery.issuer() != null
        && !BffAuthEndpoint.withoutTrailingSlashes(discovery.issuer()).equals(trimmed)) {
      throw new Failure("discovery", "the discovery document names another issuer");
    }
    discoveries.put(issuer, new Cached(discovery, System.currentTimeMillis()));
    return discovery;
  }

  @Override
  public Tokens redeem(
      BffProvider provider, Discovery discovery, String code, String verifier, String redirectUri) {
    var form = new LinkedHashMap<String, String>();
    form.put("grant_type", "authorization_code");
    form.put("code", code);
    form.put("code_verifier", verifier);
    form.put("redirect_uri", redirectUri);
    return tokens(post(provider, discovery.tokenEndpoint(), form));
  }

  @Override
  public Tokens refresh(BffProvider provider, Discovery discovery, String refreshToken) {
    var form = new LinkedHashMap<String, String>();
    form.put("grant_type", "refresh_token");
    form.put("refresh_token", refreshToken);
    return tokens(post(provider, discovery.tokenEndpoint(), form));
  }

  @Override
  public void revoke(BffProvider provider, Discovery discovery, String refreshToken) {
    if (discovery.revocationEndpoint() == null || refreshToken == null) {
      return;
    }
    try {
      var form = new LinkedHashMap<String, String>();
      form.put("token", refreshToken);
      form.put("token_type_hint", "refresh_token");
      post(provider, discovery.revocationEndpoint(), form);
    } catch (RuntimeException e) {
      log.debug("bff: the refresh token could not be revoked at the provider: {}", e.getMessage());
    }
  }

  private JsonNode get(String url) {
    try {
      var response =
          http.send(
              HttpRequest.newBuilder(URI.create(url))
                  .timeout(TIMEOUT)
                  .header("Accept", "application/json")
                  .GET()
                  .build(),
              HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() / 100 != 2) {
        throw new Failure("discovery", url + " answered " + response.statusCode());
      }
      return WireMapper.shared().readTree(response.body());
    } catch (Failure e) {
      throw e;
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new Failure("unreachable", "interrupted");
    } catch (Exception e) {
      throw new Failure("unreachable", url + ": " + e.getMessage());
    }
  }

  private JsonNode post(BffProvider provider, String url, Map<String, String> form) {
    var body =
        form.entrySet().stream()
            .map(e -> enc(e.getKey()) + "=" + enc(e.getValue()))
            .collect(Collectors.joining("&"));
    // client_secret_basic (RFC 6749 §2.3.1: both parts form-encoded before base64)
    var basic =
        Base64.getEncoder()
            .encodeToString(
                (enc(provider.clientId()) + ":" + enc(provider.clientSecret()))
                    .getBytes(StandardCharsets.UTF_8));
    try {
      var response =
          http.send(
              HttpRequest.newBuilder(URI.create(url))
                  .timeout(TIMEOUT)
                  .header("Content-Type", "application/x-www-form-urlencoded")
                  .header("Accept", "application/json")
                  .header("Authorization", "Basic " + basic)
                  .POST(HttpRequest.BodyPublishers.ofString(body))
                  .build(),
              HttpResponse.BodyHandlers.ofString());
      var json =
          response.body() == null || response.body().isBlank()
              ? WireMapper.shared().createObjectNode()
              : WireMapper.shared().readTree(response.body());
      if (response.statusCode() / 100 != 2) {
        var error = text(json, "error");
        throw new Failure(
            error != null && error.matches("[a-z_]{1,40}") ? error : "token_error",
            url + " answered " + response.statusCode());
      }
      return json;
    } catch (Failure e) {
      throw e;
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new Failure("unreachable", "interrupted");
    } catch (Exception e) {
      throw new Failure("unreachable", url + ": " + e.getMessage());
    }
  }

  private static Tokens tokens(JsonNode json) {
    var access = text(json, "access_token");
    if (access == null) {
      throw new Failure("token_error", "the token endpoint returned no access token");
    }
    var expiresIn = json.path("expires_in").asLong(300);
    return new Tokens(
        access,
        text(json, "refresh_token"),
        text(json, "id_token"),
        expiresIn > 0 ? expiresIn : 300);
  }

  private static String text(JsonNode json, String field) {
    var node = json.get(field);
    return node == null || node.isNull() || node.asText().isBlank() ? null : node.asText();
  }

  private static String enc(String value) {
    return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8);
  }
}
