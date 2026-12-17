package io.mateu.core.infra.security.bff;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sun.net.httpserver.HttpServer;
import io.mateu.core.infra.security.SignInProviders.BffProvider;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class HttpBffIdentityProviderTest {

  HttpServer server;
  String issuer;
  final List<String> seen = new ArrayList<>();
  String discovery;
  int tokenStatus = 200;
  String tokenBody =
      "{\"access_token\":\"a1\",\"refresh_token\":\"r1\",\"id_token\":\"i1\",\"expires_in\":120}";

  @BeforeEach
  void start() throws Exception {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    issuer = "http://127.0.0.1:" + server.getAddress().getPort() + "/realms/x";
    discovery =
        "{\"issuer\":\""
            + issuer
            + "\",\"authorization_endpoint\":\""
            + issuer
            + "/auth\",\"token_endpoint\":\""
            + issuer
            + "/token\",\"revocation_endpoint\":\""
            + issuer
            + "/revoke\"}";
    server.createContext(
        "/",
        ex -> {
          var body = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
          seen.add(
              ex.getRequestMethod()
                  + " "
                  + ex.getRequestURI().getPath()
                  + " "
                  + ex.getRequestHeaders().getFirst("Authorization")
                  + " "
                  + body);
          var path = ex.getRequestURI().getPath();
          var status = 200;
          var answer = "{}";
          if (path.endsWith("openid-configuration")) {
            answer = discovery;
          } else if (path.endsWith("/token")) {
            status = tokenStatus;
            answer = tokenBody;
          }
          var bytes = answer.getBytes(StandardCharsets.UTF_8);
          ex.sendResponseHeaders(status, bytes.length);
          ex.getResponseBody().write(bytes);
          ex.close();
        });
    server.start();
  }

  @AfterEach
  void stop() {
    server.stop(0);
  }

  BffProvider provider() {
    return new BffProvider("sso", issuer, "web app", "s&cret", List.of("openid"), null);
  }

  @Test
  void discoversRedeemsRefreshesAndRevokes() {
    var idp = new HttpBffIdentityProvider();
    var d = idp.discover(issuer + "/");
    assertThat(d.tokenEndpoint()).isEqualTo(issuer + "/token");
    assertThat(idp.discover(issuer + "/")).isSameAs(d); // cached
    var tokens = idp.redeem(provider(), d, "c1", "v1", "https://app/cb");
    assertThat(tokens.accessToken()).isEqualTo("a1");
    assertThat(tokens.refreshToken()).isEqualTo("r1");
    assertThat(tokens.expiresIn()).isEqualTo(120);
    var basic =
        "Basic "
            + Base64.getEncoder()
                .encodeToString("web+app:s%26cret".getBytes(StandardCharsets.UTF_8));
    assertThat(seen.get(1))
        .isEqualTo(
            "POST /realms/x/token "
                + basic
                + " grant_type=authorization_code&code=c1&code_verifier=v1&redirect_uri=https%3A%2F%2Fapp%2Fcb");
    idp.refresh(provider(), d, "r1");
    assertThat(seen.get(2)).endsWith("grant_type=refresh_token&refresh_token=r1");
    idp.revoke(provider(), d, "r1");
    assertThat(seen.get(3)).endsWith("token=r1&token_type_hint=refresh_token");
    assertThat(tokens.toString()).doesNotContain("a1");
  }

  @Test
  void aRefusalCarriesTheProvidersErrorCode() {
    var idp = new HttpBffIdentityProvider();
    var d = idp.discover(issuer);
    tokenStatus = 400;
    tokenBody = "{\"error\":\"invalid_grant\"}";
    assertThatThrownBy(() -> idp.refresh(provider(), d, "r1"))
        .isInstanceOf(BffIdentityProvider.Failure.class)
        .satisfies(
            e -> assertThat(((BffIdentityProvider.Failure) e).code()).isEqualTo("invalid_grant"));
    tokenStatus = 200;
    tokenBody = "{\"token_type\":\"Bearer\"}";
    assertThatThrownBy(() -> idp.refresh(provider(), d, "r1"))
        .satisfies(
            e -> assertThat(((BffIdentityProvider.Failure) e).code()).isEqualTo("token_error"));
    // revocation never throws, and is skipped where the provider has none
    idp.revoke(provider(), new BffIdentityProvider.Discovery(issuer, "a", "t", null, null), "r1");
  }

  @Test
  void aDiscoveryDocumentOfAnotherIssuerOrWithoutEndpointsIsRefused() {
    discovery =
        "{\"issuer\":\"https://evil.example\",\"authorization_endpoint\":\"a\",\"token_endpoint\":\"t\"}";
    assertThatThrownBy(() -> new HttpBffIdentityProvider().discover(issuer))
        .isInstanceOf(BffIdentityProvider.Failure.class);
    discovery = "{\"issuer\":\"" + issuer + "\"}";
    assertThatThrownBy(() -> new HttpBffIdentityProvider().discover(issuer))
        .isInstanceOf(BffIdentityProvider.Failure.class);
    assertThatThrownBy(() -> new HttpBffIdentityProvider().discover("http://127.0.0.1:1/none"))
        .satisfies(
            e -> assertThat(((BffIdentityProvider.Failure) e).code()).isEqualTo("unreachable"));
  }
}
