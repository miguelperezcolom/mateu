package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import java.net.InetSocketAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** The sources of a shell are called for who sees what declares them, and for nobody else. */
class YamlShellSourcesAccessSyncTest {

  private static final ObjectMapper JSON =
      new ObjectMapper()
          .findAndRegisterModules()
          .disable(com.fasterxml.jackson.databind.SerializationFeature.FAIL_ON_EMPTY_BEANS);

  static HttpServer stub;
  static Path specs;
  static final List<String> calls = new CopyOnWriteArrayList<>();

  @BeforeAll
  static void start() throws Exception {
    stub = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
    stub.createContext(
        "/",
        exchange -> {
          calls.add(exchange.getRequestURI().getPath());
          var bytes = "[{\"id\":\"1\",\"value\":\"it\"}]".getBytes();
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, bytes.length);
          try (var out = exchange.getResponseBody()) {
            out.write(bytes);
          }
        });
    stub.start();
    specs = Files.createTempDirectory("shell-sources");
    // open, with parts that are not; closed as a whole; and one inside another, closed
    mount("open", "", true);
    mount("closed", "access: {roles: [boss]}\n", false);
    write("outer.ui.yaml", "type: UI\nbasePath: /outer\nroutes:\n  - outer-r.yaml\n");
    write(
        "outer-r.yaml",
        "type: Routes\nroutes:\n  - {route: '', layout: open-s.yaml}\n"
            + "  - {route: inner, layout: closed-s.yaml}\n"
            + "  - {route: inner/home, layout: open-p.yaml}\n");
  }

  private static void mount(String name, String shell, boolean parts) throws Exception {
    var access = parts ? ", access: {roles: [boss]}" : "";
    var url = "http://localhost:" + stub.getAddress().getPort();
    write(
        name + ".ui.yaml", "type: UI\nbasePath: /" + name + "\nroutes:\n  - " + name + "-r.yaml\n");
    write(
        name + "-r.yaml",
        "type: Routes\nroutes:\n  - {route: '', layout: "
            + name
            + "-s.yaml}\n"
            + "  - {route: home, layout: "
            + name
            + "-p.yaml}\n");
    write(name + "-p.yaml", "type: Text\ntext: A page\n");
    write(
        name + "-s.yaml",
        "type: AppShell\ntitle: T\n"
            + shell
            + "contextSelectors:\n"
            + "  - {fieldName: hotel, optionsSource: {url: '"
            + url
            + "/hotel', proxy: true}}\n"
            + "  - {fieldName: vault, optionsSource: {url: '"
            + url
            + "/vault', proxy: true}"
            + access
            + "}\n"
            + "globalSearch: {source: {url: '"
            + url
            + "/search', proxy: true}"
            + access
            + "}\n"
            + "notifications: {source: {url: '"
            + url
            + "/inbox', proxy: true}, markRead: {url: '"
            + url
            + "/read', method: POST, proxy: true}"
            + access
            + "}\n"
            + "menu:\n  - {type: RouteLink, label: Home, route: home}\n");
  }

  private static void write(String name, String text) throws Exception {
    var file = specs.resolve("specs/ui/" + name);
    Files.createDirectories(file.getParent());
    Files.writeString(file, text);
  }

  @AfterAll
  static void stop() {
    stub.stop(0);
  }

  @BeforeEach
  void nothingCalled() {
    calls.clear();
  }

  private static JsonNode ask(String role, String route, String source, String field)
      throws Exception {
    var increment =
        run(
            role,
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(route)
                .actionId("_appsource")
                .parameters(Map.of("_appSource", source, "_field", field == null ? "" : field))
                .build());
    return JSON.valueToTree(increment.appData());
  }

  private static io.mateu.dtos.UIIncrementDto run(String role, RunActionRqDto rq) throws Exception {
    var thread = Thread.currentThread();
    var previous = thread.getContextClassLoader();
    thread.setContextClassLoader(
        new YamlAppShellHeaderSyncTest.Overlay(
            specs, YamlShellSourcesAccessSyncTest.class.getClassLoader()));
    try (var mateu = TestMateu.withUis()) {
      return mateu.run(
          rq, "nobody".equals(role) ? Map.of() : TestIdentities.headersWithRoles(role));
    } finally {
      thread.setContextClassLoader(previous);
    }
  }

  @ParameterizedTest(name = "{0} {1} {2}")
  @CsvSource({
    "contextOptions,vault,/vault",
    "globalSearch,,/search",
    "notifications,,/inbox",
    "notificationsRead,,/read",
  })
  void aPartThatIsNotShownIsNotAsked(String source, String field, String called) throws Exception {
    for (var route : List.of("/open", "/open/home", "/open/home?x=1")) {
      for (var role : List.of("staff", "nobody")) {
        var answer = ask(role, route, source, field);
        assertThat(answer.at("/_restfetchError/status").asInt()).as("%s", answer).isEqualTo(404);
        assertThat(calls).as("%s %s", role, route).isEmpty();
        // what is everybody's still answers
        assertThat(ask(role, route, "contextOptions", "hotel").toString()).contains("it");
        calls.clear();
      }
      assertThat(ask("boss", route, source, field).has("_restfetch")).isTrue();
      assertThat(calls).containsExactly(called);
      calls.clear();
    }
  }

  @ParameterizedTest(name = "{0} {1}")
  @CsvSource({
    "closed,contextOptions,hotel",
    "closed,globalSearch,",
    "closed,notifications,",
    "closed,notificationsRead,",
  })
  void aShellThatIsNotShownIsNotAskedAtAnyOfItsPages(String mount, String source, String field)
      throws Exception {
    for (var route : List.of("/" + mount, "/" + mount + "/home", "/" + mount + "/none")) {
      for (var role : List.of("staff", "nobody")) {
        assertThatThrownBy(() -> ask(role, route, source, field))
            .as("%s %s", role, route)
            .isInstanceOf(MateuForbiddenException.class);
        assertThat(calls).isEmpty();
      }
      assertThat(ask("boss", route, source, field).has("_restfetch")).isTrue();
      assertThat(calls).hasSize(1);
      calls.clear();
    }
  }

  /** Opened at any of its pages, and not only at its own route. */
  @ParameterizedTest
  @CsvSource({"/closed", "/closed/home", "/outer/inner", "/outer/inner/home"})
  void aShellThatIsNotShownIsNotDrawnAtAnyOfItsPages(String route) throws Exception {
    var rq = RunActionRqDto.builder().route(route).consumedRoute("_empty").actionId("").build();
    for (var role : List.of("staff", "nobody")) {
      assertThatThrownBy(() -> run(role, rq))
          .as("%s %s", role, route)
          .isInstanceOf(MateuForbiddenException.class);
    }
    assertThat(JSON.valueToTree(run("boss", rq)).toString()).contains("vault");
  }

  @ParameterizedTest
  @CsvSource({"/open", "/open/home"})
  void aPartThatIsNotShownIsNotDrawnAtAnyPage(String route) throws Exception {
    var rq = RunActionRqDto.builder().route(route).consumedRoute("_empty").actionId("").build();
    assertThat(JSON.valueToTree(run("staff", rq)).toString())
        .contains("hotel")
        .doesNotContain("vault");
    assertThat(JSON.valueToTree(run("boss", rq)).toString()).contains("hotel").contains("vault");
  }
}
