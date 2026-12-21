package io.mateu.core.infra.security.bff;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.security.SignInProviders.BffProvider;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class BffAuthEndpointTest {

  static final String ISSUER = "https://idp.example/realms/acme";
  static final BffProvider SSO =
      new BffProvider("sso", ISSUER, "mateu-web", "s3cret", List.of("openid", "profile"), null);
  static final BffIdentityProvider.Discovery DISCOVERY =
      new BffIdentityProvider.Discovery(
          ISSUER, ISSUER + "/auth", ISSUER + "/token", ISSUER + "/logout", ISSUER + "/revoke");

  /** A provider that answers like Keycloak and records what it was asked. */
  static final class FakeIdp implements BffIdentityProvider {
    final List<String> calls = new ArrayList<>();
    final List<String> revoked = new ArrayList<>();
    String nonce;
    int issued;
    boolean refuseRefresh;

    @Override
    public Discovery discover(String issuer) {
      return DISCOVERY;
    }

    @Override
    public Tokens redeem(
        BffProvider p, Discovery d, String code, String verifier, String redirectUri) {
      calls.add("redeem " + code + " " + redirectUri);
      return new Tokens(
          "access-" + ++issued, "refresh-1", idToken(ISSUER, "mateu-web", nonce), 300);
    }

    @Override
    public Tokens refresh(BffProvider p, Discovery d, String refreshToken) {
      calls.add("refresh " + refreshToken);
      if (refuseRefresh) throw new Failure("invalid_grant", "refused");
      return new Tokens("access-" + ++issued, "refresh-" + (issued + 1), null, 300);
    }

    @Override
    public void revoke(BffProvider p, Discovery d, String refreshToken) {
      revoked.add(refreshToken);
    }
  }

  static String idToken(String iss, String aud, String nonce) {
    var claims = "{\"iss\":\"" + iss + "\",\"aud\":\"" + aud + "\",\"nonce\":\"" + nonce + "\"}";
    return "h."
        + Base64.getUrlEncoder().withoutPadding().encodeToString(claims.getBytes())
        + ".sig";
  }

  /** A request the test builds. */
  static final class Rq implements BffAuthEndpoint.Request {
    String method = "GET";
    String scheme = "https";
    String contextPath = "";
    final Map<String, String> query = new HashMap<>();
    final Map<String, String> headers = new HashMap<>(Map.of("Host", "app.example"));
    final Map<String, String> cookies = new HashMap<>();

    @Override
    public String method() {
      return method;
    }

    @Override
    public String query(String name) {
      return query.get(name);
    }

    @Override
    public String header(String name) {
      return headers.get(name);
    }

    @Override
    public String cookie(String name) {
      return cookies.get(name);
    }

    @Override
    public String scheme() {
      return scheme;
    }

    @Override
    public String contextPath() {
      return contextPath;
    }
  }

  final AtomicLong now = new AtomicLong(1_000_000_000L);
  final Map<String, String> settings = new HashMap<>();
  FakeIdp idp;
  InMemoryBffSessionStore store;
  BffAuthEndpoint endpoint;

  @BeforeEach
  void setUp() {
    idp = new FakeIdp();
    store = new InMemoryBffSessionStore(now::get);
    endpoint =
        new BffAuthEndpoint(
            id -> id.equals("sso") ? SSO : null, () -> store, idp, settings::get, now::get);
  }

  static Map<String, String> queryOf(String url) {
    var out = new LinkedHashMap<String, String>();
    var raw = URI.create(url).getRawQuery();
    if (raw == null) return out;
    for (var pair : raw.split("&")) {
      var i = pair.indexOf('=');
      out.put(
          URLDecoder.decode(pair.substring(0, i), StandardCharsets.UTF_8),
          URLDecoder.decode(pair.substring(i + 1), StandardCharsets.UTF_8));
    }
    return out;
  }

  static String cookieValue(BffAuthEndpoint.Answer answer, String name) {
    for (var c : answer.headers().getOrDefault("Set-Cookie", List.of())) {
      if (c.startsWith(name + "=")) return c.substring(name.length() + 1, c.indexOf(';'));
    }
    return null;
  }

  static String setCookie(BffAuthEndpoint.Answer answer, String name) {
    return answer.headers().getOrDefault("Set-Cookie", List.of()).stream()
        .filter(c -> c.startsWith(name + "="))
        .findFirst()
        .orElse(null);
  }

  Rq post(String handle) {
    var rq = new Rq();
    rq.method = "POST";
    rq.headers.put("X-Mateu-Bff", "1");
    rq.headers.put("Origin", "https://app.example");
    if (handle != null) rq.cookies.put("mateu_bff", handle);
    return rq;
  }

  /** Runs login + callback; returns the handle cookie the browser got. */
  String signIn() {
    var login = new Rq();
    login.query.put("returnTo", "https://app.example/orders?page=2");
    var toIdp = endpoint.handle("sso/login", login);
    var authorize = queryOf(toIdp.first("Location"));
    idp.nonce = authorize.get("nonce");
    var back = new Rq();
    back.query.put("state", authorize.get("state"));
    back.query.put("code", "the-code");
    back.cookies.put("mateu_bff_state", cookieValue(toIdp, "mateu_bff_state"));
    var answer = endpoint.handle("callback", back);
    assertThat(answer.status()).isEqualTo(302);
    assertThat(answer.first("Location")).isEqualTo("https://app.example/orders?page=2");
    return cookieValue(answer, "mateu_bff");
  }

  @Test
  void loginSendsTheBrowserToTheProviderWithPkceStateAndNonce() {
    var rq = new Rq();
    rq.query.put("returnTo", "https://app.example/orders");
    var answer = endpoint.handle("sso/login", rq);
    assertThat(answer.status()).isEqualTo(302);
    var location = answer.first("Location");
    assertThat(location).startsWith(ISSUER + "/auth?");
    var q = queryOf(location);
    assertThat(q)
        .containsEntry("response_type", "code")
        .containsEntry("client_id", "mateu-web")
        .containsEntry("redirect_uri", "https://app.example/mateu/auth/bff/callback")
        .containsEntry("scope", "openid profile")
        .containsEntry("code_challenge_method", "S256");
    assertThat(q.get("code_challenge")).matches("[\\w-]{43}");
    assertThat(q.get("state")).isNotBlank();
    assertThat(q.get("nonce")).isNotBlank();
    assertThat(location).doesNotContain("s3cret");
    assertThat(setCookie(answer, "mateu_bff_state"))
        .isEqualTo(
            "mateu_bff_state="
                + q.get("state")
                + "; Path=/mateu/auth/bff; HttpOnly; SameSite=Lax; Secure; Max-Age=600");
    assertThat(answer.first("Cache-Control")).isEqualTo("no-store");
  }

  @Test
  void aFloodOfAbandonedLoginsDoesNotLockEveryoneOut() {
    // anyone can start a sign-in (a plain GET, no session): 10 000 of them never finished used to
    // fill the store, and for the next ten minutes every real sign-in came back "expired"
    for (int i = 0; i < 10_000; i++) {
      endpoint.handle("sso/login", new Rq());
    }
    assertThat(signIn()).isNotNull();
  }

  @Test
  void anUnknownProviderIsNotFound() {
    assertThat(endpoint.handle("nope/login", new Rq()).status()).isEqualTo(404);
    assertThat(endpoint.handle("../x/login", new Rq()).status()).isEqualTo(404);
  }

  @Test
  void theCallbackRedeemsTheCodeAndSetsAnHttpOnlyStrictHandle() {
    var login = new Rq();
    login.contextPath = "/crm";
    var toIdp = endpoint.handle("sso/login", login);
    var authorize = queryOf(toIdp.first("Location"));
    assertThat(authorize.get("redirect_uri"))
        .isEqualTo("https://app.example/crm/mateu/auth/bff/callback");
    idp.nonce = authorize.get("nonce");
    var back = new Rq();
    back.contextPath = "/crm";
    back.query.put("state", authorize.get("state"));
    back.query.put("code", "c1");
    back.cookies.put("mateu_bff_state", authorize.get("state"));
    var answer = endpoint.handle("callback", back);
    assertThat(answer.first("Location")).isEqualTo("https://app.example/crm/");
    var handle = cookieValue(answer, "mateu_bff");
    assertThat(handle).matches("[\\w-]{43}");
    assertThat(setCookie(answer, "mateu_bff"))
        .isEqualTo(
            "mateu_bff="
                + handle
                + "; Path=/crm/mateu/auth/bff; HttpOnly; SameSite=Strict; Secure; Max-Age=43200");
    assertThat(setCookie(answer, "mateu_bff_state")).contains("Max-Age=0");
    assertThat(idp.calls)
        .containsExactly("redeem c1 https://app.example/crm/mateu/auth/bff/callback");
    // the store never holds the handle itself
    assertThat(store.byHandle(handle)).isNull();
    assertThat(store.byHandle(BffAuthEndpoint.hash(handle))).isNotNull();
  }

  @Test
  void aCallbackThisBrowserDidNotStartIsRefused() {
    var toIdp = endpoint.handle("sso/login", new Rq());
    var authorize = queryOf(toIdp.first("Location"));
    var back = new Rq();
    back.query.put("state", authorize.get("state"));
    back.query.put("code", "c1");
    back.cookies.put("mateu_bff_state", "another");
    var answer = endpoint.handle("callback", back);
    assertThat(answer.first("Location"))
        .isEqualTo("https://app.example/?mateu_auth_error=state_mismatch");
    assertThat(cookieValue(answer, "mateu_bff")).isNull();
    assertThat(idp.calls).isEmpty();
  }

  @Test
  void anErrorAtTheProviderComesBackAsAParameter() {
    var rq = new Rq();
    rq.query.put("returnTo", "/orders#top");
    var toIdp = endpoint.handle("sso/login", rq);
    var state = queryOf(toIdp.first("Location")).get("state");
    var back = new Rq();
    back.query.put("state", state);
    back.query.put("error", "access_denied");
    back.cookies.put("mateu_bff_state", state);
    assertThat(endpoint.handle("callback", back).first("Location"))
        .isEqualTo("https://app.example/orders?mateu_auth_error=access_denied#top");
    // a replayed state is gone
    assertThat(endpoint.handle("callback", back).first("Location"))
        .isEqualTo("https://app.example/?mateu_auth_error=expired");
  }

  @Test
  void anIdTokenWithAnotherNonceIsRefused() {
    var toIdp = endpoint.handle("sso/login", new Rq());
    var state = queryOf(toIdp.first("Location")).get("state");
    idp.nonce = "forged";
    var back = new Rq();
    back.query.put("state", state);
    back.query.put("code", "c");
    back.cookies.put("mateu_bff_state", state);
    var answer = endpoint.handle("callback", back);
    assertThat(answer.first("Location")).endsWith("mateu_auth_error=invalid_id_token");
    assertThat(cookieValue(answer, "mateu_bff")).isNull();
  }

  @Test
  void idTokenChecks() {
    assertThat(
            BffAuthEndpoint.idTokenProblem(idToken(ISSUER, "mateu-web", "n"), SSO, DISCOVERY, "n"))
        .isNull();
    assertThat(
            BffAuthEndpoint.idTokenProblem(
                idToken("https://evil.example", "mateu-web", "n"), SSO, DISCOVERY, "n"))
        .isEqualTo("another issuer");
    assertThat(BffAuthEndpoint.idTokenProblem(idToken(ISSUER, "other", "n"), SSO, DISCOVERY, "n"))
        .isEqualTo("another audience");
    assertThat(BffAuthEndpoint.idTokenProblem(null, SSO, DISCOVERY, "n")).startsWith("no id token");
  }

  @Test
  void aForeignReturnToGoesHome() {
    var site = new BffAuthEndpoint.Site("https://app.example", "", true);
    assertThat(BffAuthEndpoint.sameSite("https://evil.example/x", site))
        .isEqualTo("https://app.example/");
    assertThat(BffAuthEndpoint.sameSite("//evil.example/x", site))
        .isEqualTo("https://app.example/");
    assertThat(BffAuthEndpoint.sameSite("/\\evil.example", site)).isEqualTo("https://app.example/");
    assertThat(BffAuthEndpoint.sameSite("javascript:alert(1)", site))
        .isEqualTo("https://app.example/");
    assertThat(BffAuthEndpoint.sameSite("/a?b=1", site)).isEqualTo("https://app.example/a?b=1");
    assertThat(BffAuthEndpoint.sameSite("https://APP.example/a", site))
        .isEqualTo("https://APP.example/a");
  }

  @Test
  void refreshAnswersTheTokenAndRotatesTheHandle() {
    var h1 = signIn();
    var first = endpoint.handle("refresh", post(h1));
    assertThat(first.status()).isEqualTo(200);
    assertThat(first.body())
        .isEqualTo("{\"accessToken\":\"access-1\",\"expiresIn\":300,\"provider\":\"sso\"}");
    var h2 = cookieValue(first, "mateu_bff");
    assertThat(h2).isNotNull().isNotEqualTo(h1);
    assertThat(setCookie(first, "mateu_bff")).contains("HttpOnly; SameSite=Strict; Secure");
    var second = endpoint.handle("refresh", post(h2));
    assertThat(second.status()).isEqualTo(200);
    assertThat(cookieValue(second, "mateu_bff")).isNotEqualTo(h2);
    assertThat(idp.calls).hasSize(1); // the token was still fresh: no call to the provider
  }

  @Test
  void anAccessTokenAboutToExpireIsRefreshedAtTheProvider() {
    var h1 = signIn();
    now.addAndGet(250_000); // 50 s left
    var answer = endpoint.handle("refresh", post(h1));
    assertThat(answer.body()).contains("\"accessToken\":\"access-2\"");
    assertThat(idp.calls).contains("refresh refresh-1");
    idp.refuseRefresh = true;
    now.addAndGet(290_000);
    var refused = endpoint.handle("refresh", post(cookieValue(answer, "mateu_bff")));
    assertThat(refused.status()).isEqualTo(401);
    assertThat(refused.body()).isEqualTo("{\"error\":\"expired\"}");
    assertThat(setCookie(refused, "mateu_bff")).contains("Max-Age=0");
    assertThat(store.size()).isZero();
  }

  @Test
  void theReplacedHandleStillAnswersWithinTheGraceWindow() {
    var h1 = signIn();
    var h2 = cookieValue(endpoint.handle("refresh", post(h1)), "mateu_bff");
    now.addAndGet(3_000);
    var late = endpoint.handle("refresh", post(h1));
    assertThat(late.status()).isEqualTo(200);
    assertThat(cookieValue(late, "mateu_bff")).isNull(); // the other request set the new one
    assertThat(endpoint.handle("refresh", post(h2)).status()).isEqualTo(200);
  }

  @Test
  void aReplayedHandleAfterTheGraceWindowRevokesTheWholeFamily() {
    var h1 = signIn();
    var h2 = cookieValue(endpoint.handle("refresh", post(h1)), "mateu_bff");
    now.addAndGet(11_000);
    var replay = endpoint.handle("refresh", post(h1));
    assertThat(replay.status()).isEqualTo(401);
    assertThat(replay.body()).isEqualTo("{\"error\":\"reuse_detected\"}");
    assertThat(idp.revoked).containsExactly("refresh-1");
    // the legitimate holder of the current handle is signed out too
    assertThat(endpoint.handle("refresh", post(h2)).status()).isEqualTo(401);
  }

  @Test
  void anyOlderHandleIsAReuseAtOnce() {
    var h1 = signIn();
    var h2 = cookieValue(endpoint.handle("refresh", post(h1)), "mateu_bff");
    var h3 = cookieValue(endpoint.handle("refresh", post(h2)), "mateu_bff");
    assertThat(endpoint.handle("refresh", post(h1)).body()).contains("reuse_detected");
    assertThat(endpoint.handle("refresh", post(h3)).status()).isEqualTo(401);
  }

  @Test
  void aSessionRefreshedWithoutEndDoesNotGrowTheStoreWithoutBound() {
    // every refresh rotates the handle and the store remembers the retired one (presenting it is
    // a reuse): a signed-in client refreshing in a loop made the store hold one more per request
    var handle = signIn();
    for (int i = 0; i < InMemoryBffSessionStore.MAX_HANDLES_PER_SESSION + 50; i++) {
      var answer = endpoint.handle("refresh", post(handle));
      if (answer.status() != 200) {
        break;
      }
      handle = cookieValue(answer, "mateu_bff");
    }
    assertThat(store.handleCount())
        .isLessThanOrEqualTo(InMemoryBffSessionStore.MAX_HANDLES_PER_SESSION);
    // past the cap the session is revoked whole — never trimmed, which would let an old handle
    // pass for an unknown one: the user signs in again
    assertThat(store.size()).isZero();
    assertThat(endpoint.handle("refresh", post(handle)).status()).isEqualTo(401);
    assertThat(signIn()).isNotNull();
  }

  @Test
  void refreshAndLogoutNeedTheHeaderAndOurOrigin() {
    var h1 = signIn();
    var noHeader = post(h1);
    noHeader.headers.remove("X-Mateu-Bff");
    assertThat(endpoint.handle("refresh", noHeader).status()).isEqualTo(403);
    var foreign = post(h1);
    foreign.headers.put("Origin", "https://evil.example");
    assertThat(endpoint.handle("refresh", foreign).status()).isEqualTo(403);
    assertThat(endpoint.handle("logout", foreign).status()).isEqualTo(403);
    var crossSite = post(h1);
    crossSite.headers.remove("Origin");
    crossSite.headers.put("Sec-Fetch-Site", "cross-site");
    assertThat(endpoint.handle("refresh", crossSite).status()).isEqualTo(403);
    var get = post(h1);
    get.method = "GET";
    assertThat(endpoint.handle("refresh", get).status()).isEqualTo(405);
    settings.put(BffAuthEndpoint.ALLOWED_ORIGINS, "https://evil.example");
    assertThat(endpoint.handle("refresh", foreign).status()).isEqualTo(200);
  }

  @Test
  void withoutAHandleThereIsNoSession() {
    var answer = endpoint.handle("refresh", post(null));
    assertThat(answer.status()).isEqualTo(401);
    assertThat(endpoint.handle("refresh", post("made-up")).status()).isEqualTo(401);
  }

  @Test
  void theSessionEndsAtItsMaxAge() {
    settings.put(BffAuthEndpoint.SESSION_MAX_AGE, "60");
    var h1 = signIn();
    now.addAndGet(61_000);
    assertThat(endpoint.handle("refresh", post(h1)).status()).isEqualTo(401);
  }

  @Test
  void logoutRevokesAndAnswersTheEndSessionUrl() {
    var h1 = signIn();
    var answer = endpoint.handle("logout", post(h1));
    assertThat(answer.status()).isEqualTo(200);
    assertThat(answer.body())
        .startsWith("{\"endSessionUrl\":\"" + ISSUER + "/logout?id_token_hint=");
    assertThat(answer.body())
        .contains("post_logout_redirect_uri=https%3A%2F%2Fapp.example%2F")
        .contains("client_id=mateu-web");
    assertThat(setCookie(answer, "mateu_bff")).contains("Max-Age=0");
    assertThat(idp.revoked).containsExactly("refresh-1");
    assertThat(endpoint.handle("refresh", post(h1)).status()).isEqualTo(401);
  }

  @Test
  void cookiesAreSecureUnlessPlainHttpOnALoopbackHostOrTheSettingSaysSo() {
    var rq = new Rq();
    rq.scheme = "http";
    // plain http on a public name: still Secure (the browser then refuses it — use https)
    assertThat(setCookie(endpoint.handle("sso/login", rq), "mateu_bff_state")).contains("; Secure");
    for (var local : List.of("localhost:8080", "127.0.0.1:8594", "[::1]:80", "app.localhost")) {
      rq.headers.put("Host", local);
      assertThat(setCookie(endpoint.handle("sso/login", rq), "mateu_bff_state"))
          .as(local)
          .doesNotContain("Secure");
    }
    settings.put(BffAuthEndpoint.SECURE_COOKIES, "true");
    assertThat(setCookie(endpoint.handle("sso/login", rq), "mateu_bff_state")).contains("; Secure");
    rq.headers.put("Host", "app.example");
    settings.put(BffAuthEndpoint.SECURE_COOKIES, "false");
    assertThat(setCookie(endpoint.handle("sso/login", rq), "mateu_bff_state"))
        .doesNotContain("Secure");
    assertThat(BffAuthEndpoint.isLoopback("127.evil.example")).isFalse();
    assertThat(BffAuthEndpoint.isLoopback("localhost.evil.example")).isFalse();
  }

  @Test
  void theRedirectUriCanBeConfigured() {
    settings.put(
        BffAuthEndpoint.REDIRECT_URI, "https://public.example/app/mateu/auth/bff/callback");
    var q = queryOf(endpoint.handle("sso/login", new Rq()).first("Location"));
    assertThat(q.get("redirect_uri"))
        .isEqualTo("https://public.example/app/mateu/auth/bff/callback");
  }

  @Test
  void theRequestAdaptersHelpers() {
    assertThat(BffAuthEndpoint.opOf("/crm/mateu/auth/bff/sso/login")).isEqualTo("sso/login");
    assertThat(BffAuthEndpoint.opOf("/mateu/auth/bff/refresh?x=1")).isEqualTo("refresh");
    assertThat(BffAuthEndpoint.opOf("/other")).isNull();
    assertThat(BffAuthEndpoint.opOf(null)).isNull();
    assertThat(BffAuthEndpoint.schemeOf(true)).isEqualTo("https");
    assertThat(BffAuthEndpoint.schemeOf(false)).isEqualTo("http");
    var headers = Map.of("Cookie", "a=1; mateu_bff=h1 ;empty=", "Host", "app.example");
    var rq = BffAuthEndpoint.request("POST", "https", null, headers::get, name -> "q-" + name);
    assertThat(rq.cookie("mateu_bff")).isEqualTo("h1");
    assertThat(rq.cookie("empty")).isNull();
    assertThat(rq.cookie("none")).isNull();
    assertThat(rq.contextPath()).isEmpty();
    assertThat(rq.query("x")).isEqualTo("q-x");
    assertThat(rq.method()).isEqualTo("POST");
    assertThat(rq.scheme()).isEqualTo("https");
    assertThat(BffAuthEndpoint.request("GET", "http", "/c", n -> null, n -> null).cookie("x"))
        .isNull();
    assertThat(endpoint.handle(null, new Rq()).status()).isEqualTo(404);
    assertThat(endpoint.handle("whatever", new Rq()).status()).isEqualTo(404);
  }
}
