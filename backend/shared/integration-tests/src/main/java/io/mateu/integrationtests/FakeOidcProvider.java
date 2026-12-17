package io.mateu.integrationtests;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * A minimal OpenID Connect provider for the {@code bff} parity test: discovery, a token endpoint
 * that checks the confidential client (Basic auth), the code and the redirect URI, refresh, and
 * revocation. Codes are minted by the test ({@link #code}), not by an authorize page.
 */
public final class FakeOidcProvider implements AutoCloseable {

  public static final String CLIENT_ID = "mateu-web";
  public static final String CLIENT_SECRET = "parity-secret";

  private final HttpServer server;
  private final Map<String, String[]> codes = new LinkedHashMap<>(); // code → {redirectUri, nonce}
  public final List<String> revoked = new ArrayList<>();
  private int issued;

  private FakeOidcProvider(HttpServer server) {
    this.server = server;
  }

  public static FakeOidcProvider start() throws IOException {
    var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    var idp = new FakeOidcProvider(server);
    server.createContext("/", idp::handle);
    server.start();
    return idp;
  }

  public String issuer() {
    return "http://127.0.0.1:" + server.getAddress().getPort() + "/realms/parity";
  }

  /** A code the token endpoint redeems once, for this redirect URI, with this nonce. */
  public synchronized String code(String redirectUri, String nonce) {
    var code = "code-" + (codes.size() + 1);
    codes.put(code, new String[] {redirectUri, nonce});
    return code;
  }

  private synchronized void handle(HttpExchange ex) throws IOException {
    var path = ex.getRequestURI().getPath();
    var issuer = issuer();
    if (path.endsWith("/.well-known/openid-configuration")) {
      send(
          ex,
          200,
          "{\"issuer\":\""
              + issuer
              + "\",\"authorization_endpoint\":\""
              + issuer
              + "/auth\",\"token_endpoint\":\""
              + issuer
              + "/token\",\"end_session_endpoint\":\""
              + issuer
              + "/logout\",\"revocation_endpoint\":\""
              + issuer
              + "/revoke\"}");
      return;
    }
    var form = form(new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
    var basic =
        "Basic "
            + Base64.getEncoder()
                .encodeToString((CLIENT_ID + ":" + CLIENT_SECRET).getBytes(StandardCharsets.UTF_8));
    if (!basic.equals(ex.getRequestHeaders().getFirst("Authorization"))) {
      send(ex, 401, "{\"error\":\"invalid_client\"}");
      return;
    }
    if (path.endsWith("/revoke")) {
      revoked.add(form.get("token"));
      send(ex, 200, "");
      return;
    }
    if (path.endsWith("/token") && "authorization_code".equals(form.get("grant_type"))) {
      var issuedFor = codes.remove(form.get("code"));
      if (issuedFor == null
          || !issuedFor[0].equals(form.get("redirect_uri"))
          || form.get("code_verifier") == null) {
        send(ex, 400, "{\"error\":\"invalid_grant\"}");
        return;
      }
      var claims =
          "{\"iss\":\""
              + issuer
              + "\",\"aud\":\""
              + CLIENT_ID
              + "\",\"nonce\":\""
              + issuedFor[1]
              + "\"}";
      var idToken =
          "h."
              + Base64.getUrlEncoder()
                  .withoutPadding()
                  .encodeToString(claims.getBytes(StandardCharsets.UTF_8))
              + ".s";
      send(
          ex,
          200,
          "{\"access_token\":\"access-"
              + ++issued
              + "\",\"refresh_token\":\"refresh-1\",\"id_token\":\""
              + idToken
              + "\",\"expires_in\":300,\"token_type\":\"Bearer\"}");
      return;
    }
    if (path.endsWith("/token") && "refresh_token".equals(form.get("grant_type"))) {
      send(ex, 200, "{\"access_token\":\"access-" + ++issued + "\",\"expires_in\":300}");
      return;
    }
    send(ex, 404, "{}");
  }

  private static Map<String, String> form(String body) {
    var out = new LinkedHashMap<String, String>();
    for (var pair : body.split("&")) {
      int eq = pair.indexOf('=');
      if (eq > 0) {
        out.put(
            URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8),
            URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8));
      }
    }
    return out;
  }

  private static void send(HttpExchange ex, int status, String body) throws IOException {
    var bytes = body.getBytes(StandardCharsets.UTF_8);
    ex.getResponseHeaders().add("Content-Type", "application/json");
    ex.sendResponseHeaders(status, bytes.length == 0 ? -1 : bytes.length);
    if (bytes.length > 0) {
      ex.getResponseBody().write(bytes);
    }
    ex.close();
  }

  @Override
  public void close() {
    server.stop(0);
  }
}
