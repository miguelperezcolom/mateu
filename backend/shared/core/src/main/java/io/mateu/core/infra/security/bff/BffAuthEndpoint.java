package io.mateu.core.infra.security.bff;

import com.fasterxml.jackson.databind.JsonNode;
import io.mateu.core.infra.MateuSettings;
import io.mateu.core.infra.PublicBase;
import io.mateu.core.infra.WireMapper;
import io.mateu.core.infra.security.SignInProviders;
import io.mateu.core.infra.security.SignInProviders.BffProvider;
import io.mateu.uidl.di.MateuBeanProvider;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import java.util.function.LongSupplier;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;

/**
 * The server half of a {@code bff} sign-in provider: Mateu's own server is the OpenID Connect
 * client, so the refresh token never reaches the browser. Framework-neutral; every adapter maps
 * {@code GET|POST <base>/mateu/auth/bff/**} to {@link #handle} with a thin controller.
 *
 * <ul>
 *   <li>{@code GET <id>/login?returnTo=} — Authorization Code + PKCE (S256) + state + nonce: the
 *       sign-in in progress is kept server-side under its state, bound to this browser by an
 *       HttpOnly {@code SameSite=Lax} cookie (Lax: the identity provider's redirect back is a
 *       cross-site navigation), and the browser goes to the authorize endpoint.
 *   <li>{@code GET callback} — the code is redeemed with the client secret; the id token's issuer,
 *       audience and nonce are checked (it comes straight from the token endpoint over TLS, so its
 *       signature needs no check, OIDC Core §3.1.3.7); the tokens stay here and the browser gets an
 *       opaque random handle in an {@code HttpOnly; SameSite=Strict} cookie scoped to this path,
 *       then goes back to {@code returnTo}. Errors come back as {@code ?mateu_auth_error=}.
 *   <li>{@code POST refresh} — header {@value #HEADER}{@code : 1} and an Origin of this site
 *       required. Answers {@code {accessToken, expiresIn, provider}} (refreshed at the provider
 *       when it expires within a minute) and ROTATES the handle. The handle it replaced still
 *       answers for {@value #DEFAULT_GRACE_SECONDS} seconds (two tabs refreshing at once); after
 *       that, or any older handle at any time, is a REUSE — a copy was kept somewhere: the whole
 *       family is revoked, the current handle too.
 *   <li>{@code POST logout} — revokes the session and answers the provider's end-session URL.
 * </ul>
 *
 * <p>The same contract, byte for byte, in the TypeScript, Python and .NET ports, pinned by {@code
 * conformance/server/bff-flow.json}.
 */
@Slf4j
public final class BffAuthEndpoint {

  /** Where the endpoints live, under the app's public base. */
  public static final String PATH = SignInProviders.BFF_PATH;

  /** The handle cookie. */
  public static final String COOKIE = "mateu_bff";

  /** The cookie that binds a sign-in in progress to the browser that started it. */
  public static final String STATE_COOKIE = "mateu_bff_state";

  /** The header a refresh or logout must carry (with the value {@code 1}). */
  public static final String HEADER = "X-Mateu-Bff";

  /** The query parameter an error comes back with. */
  public static final String ERROR_PARAM = "mateu_auth_error";

  public static final String REDIRECT_URI = "mateu.auth.bff.redirect-uri";
  public static final String SECURE_COOKIES = "mateu.auth.bff.secure-cookies";
  public static final String ALLOWED_ORIGINS = "mateu.auth.bff.allowed-origins";
  public static final String SESSION_MAX_AGE = "mateu.auth.bff.session-max-age";
  public static final String GRACE_SECONDS = "mateu.auth.bff.grace-seconds";

  static final long DEFAULT_SESSION_MAX_AGE = 12 * 60 * 60L;
  static final long DEFAULT_GRACE_SECONDS = 10;
  static final long PENDING_TTL_MS = InMemoryBffSessionStore.PENDING_TTL_MS;

  /** An access token with less than this left is refreshed at the provider before answering. */
  static final long REFRESH_AHEAD_MS = 60_000;

  private static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]+");
  private static final Pattern ERROR_CODE = Pattern.compile("[a-z_]{1,40}");
  private static final SecureRandom RANDOM = new SecureRandom();

  /** What the endpoint needs from a request, whatever the framework. */
  public interface Request {
    /** {@code GET} or {@code POST}. */
    String method();

    String query(String name);

    String header(String name);

    String cookie(String name);

    /** The scheme the request arrived with ({@code http} behind a TLS-terminating proxy). */
    String scheme();

    /** The framework's context path ({@code ""} for none). */
    String contextPath();
  }

  /**
   * A {@link Request} from what every framework can hand over as plain lookups: the cookie is read
   * from the {@code Cookie} header here, so an adapter needs no logic of its own.
   */
  public static Request request(
      String method,
      String scheme,
      String contextPath,
      Function<String, String> header,
      Function<String, String> query) {
    return new Request() {
      @Override
      public String method() {
        return method;
      }

      @Override
      public String query(String name) {
        return query.apply(name);
      }

      @Override
      public String header(String name) {
        return header.apply(name);
      }

      @Override
      public String cookie(String name) {
        return cookieOf(header.apply("Cookie"), name);
      }

      @Override
      public String scheme() {
        return scheme;
      }

      @Override
      public String contextPath() {
        return contextPath == null ? "" : contextPath;
      }
    };
  }

  /** {@code https} for a secure request, else {@code http}. */
  public static String schemeOf(boolean secure) {
    return secure ? "https" : "http";
  }

  /** The operation of a request path: what follows {@code /mateu/auth/bff/}; null for none. */
  public static String opOf(String path) {
    if (path == null) {
      return null;
    }
    var at = path.lastIndexOf(PATH + "/");
    if (at < 0) {
      return null;
    }
    var op = path.substring(at + PATH.length() + 1);
    int query = op.indexOf('?');
    return query >= 0 ? op.substring(0, query) : op;
  }

  /** The value of cookie {@code name} in a {@code Cookie} header, or null. */
  static String cookieOf(String header, String name) {
    if (header == null) {
      return null;
    }
    for (var part : header.split(";")) {
      var pair = part.trim();
      int eq = pair.indexOf('=');
      if (eq > 0 && pair.substring(0, eq).equals(name)) {
        var value = pair.substring(eq + 1).trim();
        return value.isEmpty() ? null : value;
      }
    }
    return null;
  }

  /** The answer: a status, headers (several {@code Set-Cookie} possible) and a body. */
  public record Answer(int status, Map<String, List<String>> headers, String body) {
    public String first(String header) {
      var values = headers.get(header);
      return values == null || values.isEmpty() ? null : values.get(0);
    }
  }

  private static final class Shared {
    static final BffSessionStore MEMORY = new InMemoryBffSessionStore();
    static final BffIdentityProvider HTTP = new HttpBffIdentityProvider();
  }

  private final Function<String, BffProvider> providers;
  private final java.util.function.Supplier<BffSessionStore> stores;
  private final BffIdentityProvider idp;
  private final Function<String, String> settings;
  private final LongSupplier clock;
  private final Object[] locks = new Object[64];

  /** The endpoint of a running app: its providers, its store bean (or memory), real HTTP. */
  public BffAuthEndpoint() {
    this(
        SignInProviders::bffProvider,
        BffAuthEndpoint::storeOfTheApp,
        Shared.HTTP,
        MateuSettings::get,
        System::currentTimeMillis);
  }

  BffAuthEndpoint(
      Function<String, BffProvider> providers,
      java.util.function.Supplier<BffSessionStore> stores,
      BffIdentityProvider idp,
      Function<String, String> settings,
      LongSupplier clock) {
    this.providers = providers;
    this.stores = stores;
    this.idp = idp;
    this.settings = settings;
    this.clock = clock;
    Arrays.setAll(locks, i -> new Object());
  }

  static BffSessionStore storeOfTheApp() {
    if (MateuBeanProvider.isInitialized()) {
      try {
        var beans = MateuBeanProvider.getSingletonBeans(BffSessionStore.class);
        if (beans != null && !beans.isEmpty()) {
          return beans.iterator().next();
        }
      } catch (RuntimeException e) {
        // no bean: memory
      }
    }
    return Shared.MEMORY;
  }

  /**
   * Answers {@code <base>/mateu/auth/bff/<op>}: {@code op} is what follows the last slash of {@link
   * #PATH} ({@code sso/login}, {@code callback}, {@code refresh}, {@code logout}).
   */
  public Answer handle(String op, Request rq) {
    if (op == null) {
      return json(404, Map.of("error", "not_found"));
    }
    try {
      var method = rq.method() == null ? "" : rq.method().toUpperCase(Locale.ROOT);
      if (method.equals("GET") && op.endsWith("/login")) {
        return login(op.substring(0, op.length() - "/login".length()), rq);
      }
      if (method.equals("GET") && op.equals("callback")) {
        return callback(rq);
      }
      if (op.equals("refresh") || op.equals("logout")) {
        if (!method.equals("POST")) {
          return json(405, Map.of("error", "method_not_allowed"));
        }
        var refused = csrfRefusal(rq);
        if (refused != null) {
          return refused;
        }
        return op.equals("refresh") ? refresh(rq) : logout(rq);
      }
      return json(404, Map.of("error", "not_found"));
    } catch (BffIdentityProvider.Failure e) {
      log.warn("bff: the identity provider failed: {}", e.getMessage());
      return json(502, Map.of("error", e.code()));
    }
  }

  // ------------------------------------------------------------------------------------ login

  private Answer login(String id, Request rq) {
    if (!ID.matcher(id).matches()) {
      return json(404, Map.of("error", "unknown_provider"));
    }
    var provider = providers.apply(id);
    if (provider == null) {
      return json(404, Map.of("error", "unknown_provider"));
    }
    var site = site(rq);
    var discovery = idp.discover(provider.issuer());
    var state = random(32);
    var nonce = random(32);
    var verifier = random(48);
    var redirectUri = redirectUri(site);
    var returnTo = sameSite(rq.query("returnTo"), site);
    stores
        .get()
        .savePending(
            state,
            new BffPendingLogin(id, nonce, verifier, redirectUri, returnTo, clock.getAsLong()));
    var query = new LinkedHashMap<String, String>();
    query.put("response_type", "code");
    query.put("client_id", provider.clientId());
    query.put("redirect_uri", redirectUri);
    query.put("scope", String.join(" ", provider.scopes()));
    query.put("state", state);
    query.put("nonce", nonce);
    query.put("code_challenge", challenge(verifier));
    query.put("code_challenge_method", "S256");
    if (provider.audience() != null) {
      query.put("audience", provider.audience());
    }
    var headers = headers();
    add(headers, "Set-Cookie", cookie(STATE_COOKIE, state, site, "Lax", 600));
    return redirect(withQuery(discovery.authorizationEndpoint(), query), headers);
  }

  // --------------------------------------------------------------------------------- callback

  private Answer callback(Request rq) {
    var site = site(rq);
    var headers = headers();
    add(headers, "Set-Cookie", cookie(STATE_COOKIE, "", site, "Lax", 0));
    var state = rq.query("state");
    var bound = rq.cookie(STATE_COOKIE);
    var pending = state == null ? null : stores.get().takePending(state);
    var home = site.origin() + site.base() + "/";
    if (pending == null || clock.getAsLong() - pending.createdAt() > PENDING_TTL_MS) {
      return redirect(withError(home, "expired"), headers);
    }
    if (bound == null || !constantTimeEquals(bound, state)) {
      // a callback this browser did not start (login CSRF): never sign it in
      return redirect(withError(pending.returnTo(), "state_mismatch"), headers);
    }
    var error = rq.query("error");
    if (error != null) {
      return redirect(
          withError(pending.returnTo(), ERROR_CODE.matcher(error).matches() ? error : "denied"),
          headers);
    }
    var code = rq.query("code");
    var provider = providers.apply(pending.providerId());
    if (code == null || provider == null) {
      return redirect(withError(pending.returnTo(), "invalid_callback"), headers);
    }
    BffIdentityProvider.Tokens tokens;
    BffIdentityProvider.Discovery discovery;
    try {
      discovery = idp.discover(provider.issuer());
      tokens = idp.redeem(provider, discovery, code, pending.codeVerifier(), pending.redirectUri());
    } catch (BffIdentityProvider.Failure e) {
      log.warn("bff: the authorization code could not be redeemed: {}", e.getMessage());
      return redirect(withError(pending.returnTo(), "token_error"), headers);
    }
    var problem = idTokenProblem(tokens.idToken(), provider, discovery, pending.nonce());
    if (problem != null) {
      log.warn("bff: the id token was refused: {}", problem);
      return redirect(withError(pending.returnTo(), "invalid_id_token"), headers);
    }
    var now = clock.getAsLong();
    var handle = random(32);
    var maxAge = sessionMaxAge();
    stores
        .get()
        .save(
            new BffSession(
                random(16),
                provider.id(),
                hash(handle),
                null,
                now,
                tokens.accessToken(),
                now + tokens.expiresIn() * 1000,
                tokens.refreshToken(),
                tokens.idToken(),
                now,
                now + maxAge * 1000));
    add(headers, "Set-Cookie", cookie(COOKIE, handle, site, "Strict", maxAge));
    return redirect(pending.returnTo(), headers);
  }

  /** Why the id token cannot be accepted, or null. */
  static String idTokenProblem(
      String idToken, BffProvider provider, BffIdentityProvider.Discovery discovery, String nonce) {
    if (idToken == null) {
      return "no id token (is 'openid' among the scopes?)";
    }
    var parts = idToken.split("\\.");
    if (parts.length < 2) {
      return "not a JWT";
    }
    JsonNode claims;
    try {
      claims = WireMapper.shared().readTree(Base64.getUrlDecoder().decode(parts[1]));
    } catch (Exception e) {
      return "unreadable claims";
    }
    var expectedIssuer =
        withoutTrailingSlashes(discovery.issuer() != null ? discovery.issuer() : provider.issuer());
    if (!expectedIssuer.equals(withoutTrailingSlashes(claims.path("iss").asText("")))) {
      return "another issuer";
    }
    var aud = claims.get("aud");
    var audiences = new ArrayList<String>();
    if (aud != null && aud.isArray()) {
      aud.forEach(a -> audiences.add(a.asText()));
    } else if (aud != null) {
      audiences.add(aud.asText());
    }
    if (!audiences.contains(provider.clientId())) {
      return "another audience";
    }
    if (nonce == null || !nonce.equals(claims.path("nonce").asText(null))) {
      return "another nonce";
    }
    return null;
  }

  // ---------------------------------------------------------------------------------- refresh

  private Answer refresh(Request rq) {
    var site = site(rq);
    var presented = rq.cookie(COOKIE);
    if (presented == null || presented.isBlank()) {
      return noSession(site, "no_session");
    }
    var store = stores.get();
    var hashed = hash(presented);
    var found = store.byHandle(hashed);
    if (found == null) {
      return noSession(site, "no_session");
    }
    synchronized (locks[Math.floorMod(found.familyId().hashCode(), locks.length)]) {
      var session = store.byHandle(hashed);
      var now = clock.getAsLong();
      if (session == null || session.expiresAt() < now) {
        if (session != null) {
          store.delete(session.familyId());
        }
        return noSession(site, "no_session");
      }
      var provider = providers.apply(session.providerId());
      if (provider == null) {
        store.delete(session.familyId());
        return noSession(site, "no_session");
      }
      if (!hashed.equals(session.currentHandle())) {
        if (hashed.equals(session.previousHandle())
            && now - session.rotatedAt() <= graceSeconds() * 1000) {
          // two tabs (or a retry) refreshed at once: the other one already rotated it
          return tokenAnswer(session, null, site, now);
        }
        log.warn(
            "bff: a superseded session handle was presented again (provider {}): the session is"
                + " revoked — a copy of the cookie was kept somewhere",
            session.providerId());
        revoke(provider, session);
        store.delete(session.familyId());
        return noSession(site, "reuse_detected");
      }
      if (session.accessExpiresAt() - now < REFRESH_AHEAD_MS) {
        if (session.refreshToken() == null) {
          store.delete(session.familyId());
          return noSession(site, "expired");
        }
        try {
          var tokens =
              idp.refresh(provider, idp.discover(provider.issuer()), session.refreshToken());
          session = session.withTokens(tokens, now);
        } catch (BffIdentityProvider.Failure e) {
          log.info("bff: the provider refused the refresh ({}): the user signs in again", e.code());
          store.delete(session.familyId());
          return noSession(site, "expired");
        }
      }
      var handle = random(32);
      session = session.rotated(hash(handle), now);
      store.save(session);
      return tokenAnswer(session, handle, site, now);
    }
  }

  private Answer tokenAnswer(BffSession session, String newHandle, Site site, long now) {
    var headers = headers();
    if (newHandle != null) {
      long left = Math.max(1, (session.expiresAt() - now) / 1000);
      add(headers, "Set-Cookie", cookie(COOKIE, newHandle, site, "Strict", left));
    }
    var body = new LinkedHashMap<String, Object>();
    body.put("accessToken", session.accessToken());
    body.put("expiresIn", Math.max(0, (session.accessExpiresAt() - now) / 1000));
    body.put("provider", session.providerId());
    return json(200, body, headers);
  }

  // ----------------------------------------------------------------------------------- logout

  private Answer logout(Request rq) {
    var site = site(rq);
    var headers = headers();
    add(headers, "Set-Cookie", cookie(COOKIE, "", site, "Strict", 0));
    var presented = rq.cookie(COOKIE);
    var body = new LinkedHashMap<String, Object>();
    if (presented != null && !presented.isBlank()) {
      var store = stores.get();
      var session = store.byHandle(hash(presented));
      if (session != null) {
        store.delete(session.familyId());
        var provider = providers.apply(session.providerId());
        if (provider != null) {
          revoke(provider, session);
          try {
            var discovery = idp.discover(provider.issuer());
            if (discovery.endSessionEndpoint() != null) {
              var query = new LinkedHashMap<String, String>();
              if (session.idToken() != null) {
                query.put("id_token_hint", session.idToken());
              }
              query.put("post_logout_redirect_uri", site.origin() + site.base() + "/");
              query.put("client_id", provider.clientId());
              body.put("endSessionUrl", withQuery(discovery.endSessionEndpoint(), query));
            }
          } catch (BffIdentityProvider.Failure e) {
            // signed out here anyway
          }
        }
      }
    }
    return json(200, body, headers);
  }

  private void revoke(BffProvider provider, BffSession session) {
    try {
      idp.revoke(provider, idp.discover(provider.issuer()), session.refreshToken());
    } catch (RuntimeException e) {
      // best effort: the session is gone here whatever the provider says
    }
  }

  // ------------------------------------------------------------------------------------- CSRF

  /**
   * A refresh or logout must carry {@value #HEADER}{@code : 1} — a header a cross-site page cannot
   * add without a CORS preflight Mateu does not grant — and, when the browser names it, an Origin
   * of this site (or one listed in {@value #ALLOWED_ORIGINS}).
   */
  private Answer csrfRefusal(Request rq) {
    if (!"1".equals(rq.header(HEADER))) {
      return json(403, Map.of("error", "missing_header"));
    }
    var origin = rq.header("Origin");
    if (origin != null && !origin.equals("null")) {
      var site = site(rq);
      if (!origin.equalsIgnoreCase(site.origin()) && !allowedOrigins().contains(origin)) {
        return json(403, Map.of("error", "foreign_origin"));
      }
    } else if (origin != null) {
      return json(403, Map.of("error", "foreign_origin"));
    }
    var fetchSite = rq.header("Sec-Fetch-Site");
    if (fetchSite != null && fetchSite.equalsIgnoreCase("cross-site")) {
      return json(403, Map.of("error", "foreign_origin"));
    }
    return null;
  }

  private List<String> allowedOrigins() {
    var raw = settings.apply(ALLOWED_ORIGINS);
    if (raw == null || raw.isBlank()) {
      return List.of();
    }
    return Arrays.stream(raw.split("[,\\s]+")).filter(s -> !s.isBlank()).toList();
  }

  // ----------------------------------------------------------------------------------- the site

  /** The browser-facing origin and public base of the app. */
  record Site(String origin, String base, boolean secure) {}

  /** {@code s} without its trailing slashes (a loop, not a regex: linear on any input). */
  static String withoutTrailingSlashes(String s) {
    var end = s.length();
    while (end > 0 && s.charAt(end - 1) == '/') {
      end--;
    }
    return s.substring(0, end);
  }

  /** {@code localhost}, {@code *.localhost}, {@code 127.x.x.x} or {@code [::1]}, any port. */
  static boolean isLoopback(String hostAndPort) {
    var h = hostAndPort.toLowerCase(Locale.ROOT);
    if (h.startsWith("[")) {
      return h.startsWith("[::1]");
    }
    var colon = h.indexOf(':');
    var name = colon >= 0 ? h.substring(0, colon) : h;
    return name.equals("localhost")
        || name.endsWith(".localhost")
        || name.matches("127\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}");
  }

  Site site(Request rq) {
    var trusted = PublicBase.trustsForwardedPrefix();
    var scheme = rq.scheme() == null ? "http" : rq.scheme().toLowerCase(Locale.ROOT);
    var host = rq.header("Host");
    if (trusted) {
      var forwardedProto = firstOf(rq.header("X-Forwarded-Proto"));
      if (forwardedProto != null && forwardedProto.matches("(?i)https?")) {
        scheme = forwardedProto.toLowerCase(Locale.ROOT);
      }
      var forwardedHost = firstOf(rq.header("X-Forwarded-Host"));
      if (forwardedHost != null) {
        host = forwardedHost;
      }
    }
    if (host == null || !host.matches("[A-Za-z0-9.\\-\\[\\]:]+")) {
      host = "localhost";
    }
    var base = PublicBase.of(rq.contextPath(), rq.header(PublicBase.FORWARDED_PREFIX_HEADER));
    var secureSetting = settings.apply(SECURE_COOKIES);
    // Secure by default; only plain http on a loopback host (local development) goes without it,
    // unless mateu.auth.bff.secure-cookies says otherwise (false: the explicit development switch)
    boolean secure =
        secureSetting != null && !secureSetting.isBlank()
            ? Boolean.parseBoolean(secureSetting.trim())
            : scheme.equals("https") || !isLoopback(host);
    return new Site(scheme + "://" + host.toLowerCase(Locale.ROOT), base, secure);
  }

  private String redirectUri(Site site) {
    var configured = settings.apply(REDIRECT_URI);
    return configured != null && !configured.isBlank()
        ? configured.trim()
        : site.origin() + site.base() + PATH + "/callback";
  }

  /** {@code returnTo} when it is a URL of this site, else the app's root. */
  static String sameSite(String returnTo, Site site) {
    var home = site.origin() + site.base() + "/";
    if (returnTo == null || returnTo.isBlank()) {
      return home;
    }
    try {
      if (returnTo.startsWith("/") && !returnTo.startsWith("//") && !returnTo.startsWith("/\\")) {
        return site.origin() + returnTo;
      }
      var uri = URI.create(returnTo);
      var origin =
          uri.getScheme() == null || uri.getAuthority() == null
              ? null
              : uri.getScheme().toLowerCase(Locale.ROOT)
                  + "://"
                  + uri.getAuthority().toLowerCase(Locale.ROOT);
      return site.origin().equals(origin) ? returnTo : home;
    } catch (IllegalArgumentException e) {
      return home;
    }
  }

  private long sessionMaxAge() {
    return positive(settings.apply(SESSION_MAX_AGE), DEFAULT_SESSION_MAX_AGE);
  }

  private long graceSeconds() {
    var raw = settings.apply(GRACE_SECONDS);
    if (raw == null || raw.isBlank()) return DEFAULT_GRACE_SECONDS;
    try {
      return Math.max(0, Long.parseLong(raw.trim()));
    } catch (NumberFormatException e) {
      return DEFAULT_GRACE_SECONDS;
    }
  }

  private static long positive(String raw, long fallback) {
    if (raw == null || raw.isBlank()) return fallback;
    try {
      var value = Long.parseLong(raw.trim());
      return value > 0 ? value : fallback;
    } catch (NumberFormatException e) {
      return fallback;
    }
  }

  // ---------------------------------------------------------------------------------- helpers

  /** {@code name=value; Path=<base>/mateu/auth/bff; HttpOnly; SameSite=…[; Secure]; Max-Age=…}. */
  static String cookie(String name, String value, Site site, String sameSite, long maxAge) {
    return name
        + "="
        + value
        + "; Path="
        + site.base()
        + PATH
        + "; HttpOnly; SameSite="
        + sameSite
        + (site.secure() ? "; Secure" : "")
        + "; Max-Age="
        + maxAge;
  }

  private Answer noSession(Site site, String error) {
    var headers = headers();
    add(headers, "Set-Cookie", cookie(COOKIE, "", site, "Strict", 0));
    return json(401, Map.of("error", error), headers);
  }

  private static Map<String, List<String>> headers() {
    var headers = new LinkedHashMap<String, List<String>>();
    headers.put("Cache-Control", new ArrayList<>(List.of("no-store")));
    return headers;
  }

  private static void add(Map<String, List<String>> headers, String name, String value) {
    headers.computeIfAbsent(name, k -> new ArrayList<>()).add(value);
  }

  private static Answer redirect(String location, Map<String, List<String>> headers) {
    add(headers, "Location", location);
    return new Answer(302, headers, "");
  }

  private static Answer json(int status, Map<String, ?> body) {
    return json(status, body, headers());
  }

  private static Answer json(int status, Map<String, ?> body, Map<String, List<String>> headers) {
    add(headers, "Content-Type", "application/json");
    return new Answer(status, headers, SignInProviders.toJson(body));
  }

  static String withQuery(String url, Map<String, String> query) {
    var sb = new StringBuilder(url);
    var sep = url.contains("?") ? '&' : '?';
    for (var e : query.entrySet()) {
      sb.append(sep).append(enc(e.getKey())).append('=').append(enc(e.getValue()));
      sep = '&';
    }
    return sb.toString();
  }

  static String withError(String url, String code) {
    var hash = url.indexOf('#');
    var head = hash >= 0 ? url.substring(0, hash) : url;
    var tail = hash >= 0 ? url.substring(hash) : "";
    return withQuery(head, Map.of(ERROR_PARAM, code)) + tail;
  }

  private static String enc(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
  }

  private static String firstOf(String header) {
    if (header == null) return null;
    var comma = header.indexOf(',');
    var v = (comma >= 0 ? header.substring(0, comma) : header).trim();
    return v.isEmpty() ? null : v;
  }

  static String random(int bytes) {
    var b = new byte[bytes];
    RANDOM.nextBytes(b);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
  }

  static String challenge(String verifier) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(sha256(verifier));
  }

  /** What the store keeps instead of a handle. */
  static String hash(String handle) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(sha256(handle));
  }

  private static byte[] sha256(String value) {
    try {
      return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.US_ASCII));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private static boolean constantTimeEquals(String a, String b) {
    return MessageDigest.isEqual(
        a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
  }
}
