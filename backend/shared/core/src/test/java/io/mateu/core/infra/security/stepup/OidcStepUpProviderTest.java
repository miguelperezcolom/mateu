package io.mateu.core.infra.security.stepup;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.testutil.FakeHttpRequest;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.security.CallerIdentity;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * The IdP-delegated verifier against a fake identity provider: the authorization URL asks for a
 * fresh re-authentication at the configured level, and the answer is accepted only for a fresh,
 * matching ID token of the caller, redeemed with this request's PKCE verifier.
 */
class OidcStepUpProviderTest {

  static final String CLIENT = "mateu-app";
  HttpServer idp;
  String issuer;

  /** What the fake token endpoint answers: the ID token's claims (null: HTTP 400). */
  final AtomicReference<Map<String, Object>> claims = new AtomicReference<>();

  final AtomicReference<Map<String, String>> redeemed = new AtomicReference<>();
  final AtomicReference<String> authorization = new AtomicReference<>();

  @BeforeEach
  void start() throws Exception {
    idp = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    issuer = "http://127.0.0.1:" + idp.getAddress().getPort() + "/realms/demo";
    idp.createContext(
        "/realms/demo/.well-known/openid-configuration",
        exchange -> {
          var body =
              new ObjectMapper()
                  .writeValueAsBytes(
                      Map.of(
                          "issuer", issuer,
                          "authorization_endpoint", issuer + "/protocol/openid-connect/auth",
                          "token_endpoint", issuer + "/protocol/openid-connect/token"));
          exchange.sendResponseHeaders(200, body.length);
          exchange.getResponseBody().write(body);
          exchange.close();
        });
    idp.createContext(
        "/realms/demo/protocol/openid-connect/token",
        exchange -> {
          redeemed.set(
              form(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8)));
          authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
          var c = claims.get();
          if (c == null) {
            exchange.sendResponseHeaders(400, -1);
            exchange.close();
            return;
          }
          var payload =
              Base64.getUrlEncoder()
                  .withoutPadding()
                  .encodeToString(new ObjectMapper().writeValueAsBytes(c));
          var body =
              new ObjectMapper()
                  .writeValueAsBytes(
                      Map.of("id_token", "eyJhbGciOiJSUzI1NiJ9." + payload + ".sig"));
          exchange.sendResponseHeaders(200, body.length);
          exchange.getResponseBody().write(body);
          exchange.close();
        });
    idp.start();
    System.setProperty(OidcStepUpProvider.PREFIX + "issuer", issuer);
    System.setProperty(OidcStepUpProvider.PREFIX + "client-id", CLIENT);
    System.setProperty(OidcStepUpProvider.PREFIX + "client-secret", "s3cret");
    System.setProperty(OidcStepUpProvider.PREFIX + "redirect-uri", "https://app.example.com/");
    System.setProperty(OidcStepUpProvider.PREFIX + "acr-values", "gold");
  }

  @AfterEach
  void stop() {
    idp.stop(0);
    for (var key :
        List.of("issuer", "client-id", "client-secret", "redirect-uri", "acr-values", "max-age")) {
      System.clearProperty(OidcStepUpProvider.PREFIX + key);
    }
  }

  @Test
  void theAuthorizationUrlAsksForAFreshReAuthenticationAtTheLevel() {
    var provider = new OidcStepUpProvider();
    assertThat(OidcStepUpProvider.configured()).isTrue();
    var url = provider.redirectUrl(ana(), request("ana"));
    assertThat(url).startsWith(issuer + "/protocol/openid-connect/auth?");
    var q = form(URI.create(url).getRawQuery());
    assertThat(q)
        .containsEntry("response_type", "code")
        .containsEntry("client_id", CLIENT)
        .containsEntry("redirect_uri", "https://app.example.com/")
        .containsEntry("scope", "openid")
        .containsEntry("max_age", "0")
        .containsEntry("prompt", "login")
        .containsEntry("acr_values", "gold")
        .containsEntry("code_challenge_method", "S256")
        .containsEntry("login_hint", "ana");
    assertThat(q.get("state")).startsWith(OidcStepUpProvider.STATE_PREFIX);
    assertThat(q.get("nonce")).isNotBlank();
  }

  @Test
  void aFreshReAuthenticationOfTheCallerAtTheLevelConfirms() {
    var provider = new OidcStepUpProvider();
    var rq = request("ana");
    var q = form(URI.create(provider.redirectUrl(ana(), rq)).getRawQuery());
    claims.set(goodClaims(q.get("nonce")));
    assertThat(provider.verify(callback(q.get("state")), ana(), rq)).isTrue();
    // the code was redeemed with the PKCE verifier matching the challenge, and the client's secret
    assertThat(OidcStepUpProvider.challenge(redeemed.get().get("code_verifier")))
        .isEqualTo(q.get("code_challenge"));
    assertThat(redeemed.get())
        .containsEntry("code", "the-code")
        .containsEntry("grant_type", "authorization_code");
    assertThat(authorization.get()).startsWith("Basic ");
  }

  @Test
  void everyMismatchRefuses() {
    var provider = new OidcStepUpProvider();
    var rq = request("ana");
    var q = form(URI.create(provider.redirectUrl(ana(), rq)).getRawQuery());
    var state = q.get("state");
    var nonce = q.get("nonce");
    Map<String, Map<String, Object>> cases = new LinkedHashMap<>();
    cases.put("another nonce", with(goodClaims(nonce), "nonce", "x"));
    cases.put("another level", with(goodClaims(nonce), "acr", "silver"));
    cases.put("another user", with(goodClaims(nonce), "preferred_username", "mallory"));
    cases.put("another audience", with(goodClaims(nonce), "aud", "other-app"));
    cases.put("another issuer", with(goodClaims(nonce), "iss", "https://evil.example.com"));
    cases.put("an old sign-in", with(goodClaims(nonce), "auth_time", StepUpTokens.now() - 3600));
    cases.put("expired", with(goodClaims(nonce), "exp", StepUpTokens.now() - 3600));
    for (var c : cases.entrySet()) {
      claims.set(c.getValue());
      assertThat(provider.verify(callback(state), ana(), rq)).as(c.getKey()).isFalse();
    }
    // the code refused by the IdP
    claims.set(null);
    assertThat(provider.verify(callback(state), ana(), rq)).isFalse();
  }

  @Test
  void aStateIssuedToAnotherCallerOrTamperedRefuses() {
    var provider = new OidcStepUpProvider();
    var q = form(URI.create(provider.redirectUrl(ana(), request("ana"))).getRawQuery());
    claims.set(goodClaims(q.get("nonce")));
    var bob = CallerIdentity.withRoles("bob", List.of());
    assertThat(provider.verify(callback(q.get("state")), bob, request("bob"))).isFalse();
    assertThat(provider.verify(callback(q.get("state") + "x"), ana(), request("ana"))).isFalse();
    assertThat(provider.verify("code=the-code", ana(), request("ana"))).isFalse();
    assertThat(
            provider.verify("error=access_denied&state=" + q.get("state"), ana(), request("ana")))
        .isFalse();
  }

  @Test
  void aPlainHttpTokenEndpointIsRefusedButOnLocalhost() {
    assertThat(OidcStepUpProvider.secureEnough("https://idp.example.com/token")).isTrue();
    assertThat(OidcStepUpProvider.secureEnough("http://idp.example.com/token")).isFalse();
    assertThat(OidcStepUpProvider.secureEnough("http://localhost:8080/token")).isTrue();
  }

  // ─────────────────────────────────────────────────────────────────────────────────────────────

  private Map<String, Object> goodClaims(String nonce) {
    var now = StepUpTokens.now();
    var c = new HashMap<String, Object>();
    c.put("iss", issuer);
    c.put("aud", List.of(CLIENT));
    c.put("azp", CLIENT);
    c.put("exp", now + 300);
    c.put("iat", now);
    c.put("auth_time", now);
    c.put("nonce", nonce);
    c.put("acr", "gold");
    c.put("preferred_username", "ana");
    return c;
  }

  private static Map<String, Object> with(Map<String, Object> claims, String key, Object value) {
    var copy = new HashMap<>(claims);
    copy.put(key, value);
    return copy;
  }

  private static String callback(String state) {
    return "state=" + java.net.URLEncoder.encode(state, StandardCharsets.UTF_8) + "&code=the-code";
  }

  private static CallerIdentity ana() {
    return CallerIdentity.withRoles("ana", List.of("clerk"));
  }

  private static FakeHttpRequest request(String name) {
    var rq = new FakeHttpRequest(RunActionRqDto.builder().route("/x").actionId("go").build());
    TestIdentities.headersFor(name, "clerk").forEach(rq::withHeader);
    return rq;
  }

  private static Map<String, String> form(String query) {
    var out = new HashMap<String, String>();
    for (var pair : query.split("&")) {
      var eq = pair.indexOf('=');
      out.put(
          URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8),
          URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8));
    }
    return out;
  }
}
