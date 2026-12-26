package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.RestDataSource;
import io.mateu.uidl.data.RestSourceEntry;
import io.mateu.uidl.data.RestSourceProvenance;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.RestSourceCatalogSupplier;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * What the server calls a proxied source with: what the source declares, and nothing of who is
 * signed in. The service sees the application.
 */
class ProxiedCallHeadersTest {

  /** What the HTTP client writes for any call, whoever it is for. */
  private static final List<String> OF_ANY_CALL =
      List.of(
          "accept",
          "connection",
          "content-length",
          "host",
          "http2-settings",
          "upgrade",
          "user-agent");

  /** What a signed-in browser, or a proxy in front of the application, says of the user. */
  private static final Map<String, String> SIGNED_IN =
      Map.of(
          TestIdentities.NAME_HEADER,
          "ann-secret",
          TestIdentities.ROLES_HEADER,
          "finance-secret",
          "Authorization",
          "Bearer token-secret",
          "Cookie",
          "JSESSIONID=session-secret",
          "X-Forwarded-User",
          "forwarded-secret",
          "X-User",
          "user-secret",
          "X-Auth-Request-Email",
          "email-secret",
          "X-Amzn-Oidc-Data",
          "oidc-secret",
          "X-Session-Id",
          "own-secret");

  @UI("/called")
  public static class Called {
    public String id = "7";
    public String plain;
    public String told;

    @Load(url = "/plain/${state.id}", proxy = true, resultPath = "name", into = "plain")
    public Component bare = Card.builder().id("bare").content(new Text("b")).build();

    @Load(source = "own", proxy = true, resultPath = "name", into = "told")
    public Component declared = Card.builder().id("declared").content(new Text("d")).build();
  }

  /** The application's catalogue, with a source that declares headers and a body. */
  public static class Catalogue implements RestSourceCatalogSupplier {
    @Override
    public List<RestSourceEntry> restSources() {
      return List.of(
          new RestSourceEntry(
              "own",
              RestDataSource.builder()
                  .url("/own/${state.id}")
                  .method("POST")
                  .proxy(true)
                  .headers(
                      Map.of(
                          "X-Tenant", "acme",
                          "X-Record", "${state.id}",
                          "Content-Type", "application/json"))
                  .body("{\"id\":\"${state.id}\"}")
                  .build(),
              RestSourceProvenance.existing,
              Map.of(),
              "",
              "",
              null,
              "",
              null));
    }
  }

  private record Call(String uri, Map<String, List<String>> headers, String body) {}

  private static final List<Call> CALLS = new CopyOnWriteArrayList<>();
  private static HttpServer upstream;

  @BeforeAll
  static void serve() throws Exception {
    upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/",
        exchange -> {
          var headers = new TreeMap<String, List<String>>();
          exchange
              .getRequestHeaders()
              .forEach((name, values) -> headers.put(name.toLowerCase(Locale.ROOT), values));
          CALLS.add(
              new Call(
                  exchange.getRequestURI().toString(),
                  headers,
                  new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8)));
          var bytes = "{\"name\":\"Ann\"}".getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(200, bytes.length);
          exchange.getResponseBody().write(bytes);
          exchange.close();
        });
    upstream.start();
    System.setProperty(
        "mateu.self-base-url", "http://127.0.0.1:" + upstream.getAddress().getPort());
  }

  @AfterAll
  static void stop() {
    upstream.stop(0);
    System.clearProperty("mateu.self-base-url");
  }

  @BeforeEach
  void forget() {
    CALLS.clear();
  }

  private Call calledFor(String part) {
    JsonNode answer;
    try (var mateu = TestMateu.withUisAndBeans(List.of(new Catalogue()), Called.class)) {
      mateu.renderer(TestMateu.LOADS_LATER);
      answer =
          new ObjectMapper()
              .findAndRegisterModules()
              .valueToTree(
                  mateu.run(
                      RunActionRqDto.builder()
                          .route("/called")
                          .consumedRoute("/called")
                          .serverSideType(Called.class.getName())
                          .actionId("__restfetch__")
                          .componentState(Map.of("id", "7"))
                          .parameters(Map.of("_sourceKind", "part", "_sourceId", part))
                          .build(),
                      SIGNED_IN));
    }
    assertThat(answer.path("appData").path("_restfetch").path("value").asText())
        .as(answer.toString())
        .isEqualTo("Ann");
    assertThat(CALLS).hasSize(1);
    return CALLS.get(0);
  }

  private static void saysNothingOfTheUser(Call call) {
    assertThat(call.toString()).doesNotContain("-secret").doesNotContain("Bearer");
  }

  @Test
  void aCallCarriesNothingOfWhoIsSignedIn() {
    var call = calledFor("bare");
    assertThat(call.uri()).isEqualTo("/plain/7");
    assertThat(OF_ANY_CALL).containsAll(call.headers().keySet());
    saysNothingOfTheUser(call);
  }

  @Test
  void aSourceWithItsOwnHeadersSendsThoseAndNothingElse() {
    var call = calledFor("declared");
    assertThat(call.uri()).isEqualTo("/own/7");
    assertThat(call.body()).isEqualTo("{\"id\":\"7\"}");
    assertThat(call.headers())
        .containsEntry("x-tenant", List.of("acme"))
        .containsEntry("x-record", List.of("7"));
    var others = new java.util.HashSet<>(call.headers().keySet());
    others.removeAll(List.of("x-tenant", "x-record", "content-type"));
    assertThat(OF_ANY_CALL).containsAll(others);
    saysNothingOfTheUser(call);
  }
}
