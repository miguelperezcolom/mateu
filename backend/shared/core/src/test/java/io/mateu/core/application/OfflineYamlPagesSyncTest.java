package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.infra.WireMapper;
import io.mateu.core.infra.offline.OfflineActions;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Definition-only YAML pages taken offline (design/offline/protocol.md §7): a dataset bound to REST
 * sources of the catalogue is pulled by the server from its {@code list} source (page after page),
 * a device's changes go to its {@code create}/{@code update}/{@code delete} sources, and the pack
 * of a YAML route is its structure. Fixture: {@code offline-yaml/specs/ui}, against a parts API
 * served here at 127.0.0.1:8737.
 */
class OfflineYamlPagesSyncTest {

  static final int PORT = 8737;
  static final ObjectMapper JSON = new ObjectMapper();
  static final Map<String, Map<String, Object>> PARTS = new LinkedHashMap<>();
  static final AtomicInteger LIST_CALLS = new AtomicInteger();
  static HttpServer api;

  @BeforeAll
  static void serve() throws IOException {
    api = HttpServer.create(new InetSocketAddress("127.0.0.1", PORT), 0);
    api.createContext("/parts", OfflineYamlPagesSyncTest::handle);
    api.start();
  }

  @AfterAll
  static void stop() {
    api.stop(0);
  }

  @BeforeEach
  void seed() {
    PARTS.clear();
    PARTS.put("p1", part("p1", "PU-1", "Pump", "hydraulics"));
    PARTS.put("p2", part("p2", "VA-2", "Valve", "hydraulics"));
    PARTS.put("p3", part("p3", "FU-3", "Fuse", "electrics"));
    LIST_CALLS.set(0);
  }

  static Map<String, Object> part(String id, String code, String name, String category) {
    var p = new LinkedHashMap<String, Object>();
    p.put("id", id);
    p.put("code", code);
    p.put("name", name);
    p.put("category", category);
    return p;
  }

  /** The parts API: pages of at most TWO (whatever size is asked), so a pull needs two calls. */
  @SuppressWarnings("unchecked")
  static void handle(HttpExchange exchange) throws IOException {
    var path = exchange.getRequestURI().getPath();
    var id = path.length() > "/parts/".length() ? path.substring("/parts/".length()) : null;
    var method = exchange.getRequestMethod();
    Object answer = null;
    int status = 200;
    if ("GET".equals(method) && id == null) {
      LIST_CALLS.incrementAndGet();
      var query = query(exchange.getRequestURI().getRawQuery());
      int page = Integer.parseInt(query.getOrDefault("page", "0"));
      var all = new ArrayList<>(PARTS.values());
      var from = Math.min(all.size(), page * 2);
      answer =
          Map.of(
              "content", all.subList(from, Math.min(all.size(), from + 2)),
              "totalElements", all.size());
    } else if ("GET".equals(method)) {
      answer = PARTS.get(id);
      status = answer == null ? 404 : 200;
    } else if ("POST".equals(method)) {
      var body = JSON.readValue(exchange.getRequestBody(), Map.class);
      if ("Taken".equals(body.get("name"))) {
        status = 422;
        answer = Map.of("message", "That name is taken");
      } else {
        // the API assigns its own id: the device's is replaced
        var assigned = "srv-" + body.get("id");
        body.put("id", assigned);
        PARTS.put(assigned, body);
        answer = body;
        status = 201;
      }
    } else if ("PUT".equals(method)) {
      if ("boom".equals(id)) {
        status = 503;
      } else if (!PARTS.containsKey(id)) {
        status = 404;
      } else {
        var body = JSON.readValue(exchange.getRequestBody(), Map.class);
        PARTS.get(id).putAll(body);
        answer = PARTS.get(id);
      }
    } else if ("DELETE".equals(method)) {
      status = PARTS.remove(id) == null ? 404 : 204;
    }
    var bytes =
        answer == null
            ? new byte[0]
            : JSON.writeValueAsString(answer).getBytes(StandardCharsets.UTF_8);
    exchange.getResponseHeaders().add("Content-Type", "application/json");
    exchange.sendResponseHeaders(status, bytes.length == 0 ? -1 : bytes.length);
    if (bytes.length > 0) {
      exchange.getResponseBody().write(bytes);
    }
    exchange.close();
  }

  static Map<String, String> query(String raw) {
    var out = new HashMap<String, String>();
    if (raw != null) {
      for (var pair : raw.split("&")) {
        var kv = pair.split("=", 2);
        out.put(kv[0], kv.length > 1 ? kv[1] : "");
      }
    }
    return out;
  }

  // ------------------------------------------------------------------------------- helpers

  static <T> T withMateu(Function<TestMateu, T> body) {
    return SpecsFixture.over(
        "offline-yaml",
        () -> {
          try (var mateu = TestMateu.withUisAndBeans(List.of())) {
            return body.apply(mateu);
          }
        });
  }

  @SuppressWarnings("unchecked")
  static Map<String, Object> json(Object answer) {
    return WireMapper.shared().convertValue(answer, Map.class);
  }

  @SuppressWarnings("unchecked")
  static Map<String, Object> offline(
      TestMateu mateu, String actionId, String key, Map<String, Object> parameters) {
    var answer =
        json(
            mateu.run(
                RunActionRqDto.builder()
                    .route("")
                    .consumedRoute("")
                    .actionId(actionId)
                    .initiatorComponentId("app")
                    .componentState(Map.of())
                    .parameters(parameters)
                    .build()));
    var fragments = (List<Map<String, Object>>) answer.get("fragments");
    if (fragments == null || fragments.isEmpty() || fragments.get(0).get("data") == null) {
      // an error answer: its message, for the assertion
      var messages = (List<Map<String, Object>>) answer.get("messages");
      return Map.of("error", messages == null || messages.isEmpty() ? "" : messages.get(0));
    }
    return (Map<String, Object>) ((Map<String, Object>) fragments.get(0).get("data")).get(key);
  }

  static Map<String, Object> push(TestMateu mateu, String dataset, Map<String, Object> change) {
    var parameters = new LinkedHashMap<String, Object>();
    parameters.put("dataset", dataset);
    parameters.put("change", change);
    return offline(mateu, OfflineActions.PUSH, OfflineActions.PUSH_KEY, parameters);
  }

  /** What a call answers, or {@code {refused: true}} when it is refused (a 403). */
  static Map<String, Object> refusal(java.util.function.Supplier<Map<String, Object>> call) {
    try {
      return call.get();
    } catch (io.mateu.core.application.security.MateuForbiddenException e) {
      return Map.of("refused", true);
    }
  }

  static Map<String, Object> change(String op, String key, Map<String, Object> record) {
    var change = new LinkedHashMap<String, Object>();
    change.put("op", op);
    change.put("key", key);
    change.put("record", record);
    change.put("changeId", java.util.UUID.randomUUID().toString());
    return change;
  }

  @SuppressWarnings("unchecked")
  static List<Map<String, Object>> list(Map<String, Object> map, String key) {
    return (List<Map<String, Object>>) map.get(key);
  }

  // ------------------------------------------------------------------------------- tests

  @Test
  @SuppressWarnings("unchecked")
  void theManifestNamesTheSourcesEachDatasetAnswers() {
    var manifest =
        withMateu(m -> offline(m, OfflineActions.MANIFEST, OfflineActions.MANIFEST_KEY, Map.of()));
    // `broken` names a source the catalogue does not hold: left out
    assertThat(list(manifest, "datasets"))
        .extracting(d -> d.get("name"))
        .containsExactly("parts", "notes");
    var parts = list(manifest, "datasets").get(0);
    assertThat(parts)
        .containsEntry("key", "id")
        .containsEntry("direction", "both")
        .containsEntry("canCreateOffline", true)
        .containsEntry("versionField", null);
    assertThat((Map<String, Object>) parts.get("rest"))
        .containsEntry("list", "parts")
        .containsEntry("record", "part")
        .containsEntry("create", "part-create")
        .containsEntry("update", "part-update")
        .containsEntry("delete", "part-delete");
    var notes = list(manifest, "datasets").get(1);
    assertThat(notes).containsEntry("canCreateOffline", false);
    assertThat((Map<String, Object>) notes.get("rest"))
        .containsEntry("searchable", List.of("name"));
    assertThat(list(manifest, "routes"))
        .containsExactly(
            Map.of("route", "/parts", "dataset", "parts"),
            Map.of("route", "/notes", "dataset", "notes"));
  }

  @Test
  void thePullCallsTheListSourcePageAfterPageAndAnswersTheWholeSet() {
    var pages =
        withMateu(
            m -> {
              var first =
                  offline(
                      m, OfflineActions.PULL, OfflineActions.PULL_KEY, Map.of("dataset", "parts"));
              var parameters = new HashMap<String, Object>();
              parameters.put("dataset", "parts");
              parameters.put("cursor", first.get("nextCursor"));
              var again = offline(m, OfflineActions.PULL, OfflineActions.PULL_KEY, parameters);
              return List.of(first, again);
            });
    var first = pages.get(0);
    assertThat(list(first, "upserts"))
        .extracting(r -> r.get("name"))
        .containsExactly("Pump", "Valve", "Fuse");
    assertThat(first).containsEntry("resetRequired", true).containsEntry("more", false);
    // three parts in pages of two: page 0 and page 1, twice (the second pull too)
    assertThat(LIST_CALLS.get()).isEqualTo(4);
    // nothing changed: the same cursor answers nothing
    assertThat(list(pages.get(1), "upserts")).isEmpty();
  }

  @Test
  void changesMadeOnTheDeviceGoToTheWriteSources() {
    var answers =
        withMateu(
            m ->
                List.of(
                    push(m, "parts", change("create", "dev-1", part("dev-1", "BO-9", "Bolt", "x"))),
                    push(
                        m,
                        "parts",
                        change("update", "p1", part("p1", "PU-1", "Big pump", "hydraulics"))),
                    push(m, "parts", change("delete", "p3", null)),
                    push(m, "parts", change("delete", "gone", null)),
                    push(m, "parts", change("update", "gone", part("gone", "-", "x", "x"))),
                    push(m, "parts", change("create", "dev-2", part("dev-2", "-", "Taken", "x"))),
                    push(m, "parts", change("update", "boom", part("boom", "-", "x", "x"))),
                    refusal(
                        () ->
                            push(m, "notes", change("update", "p1", part("p1", "-", "x", "x"))))));
    // the API's own key comes back with the stored record
    assertThat(answers.get(0)).containsEntry("result", "accepted");
    @SuppressWarnings("unchecked")
    var stored = (Map<String, Object>) answers.get(0).get("stored");
    assertThat(stored).containsEntry("id", "srv-dev-1").containsEntry("name", "Bolt");
    assertThat(PARTS).containsKey("srv-dev-1");
    assertThat(answers.get(1)).containsEntry("result", "accepted");
    assertThat(PARTS.get("p1")).containsEntry("name", "Big pump");
    assertThat(answers.get(2)).containsEntry("result", "accepted");
    assertThat(PARTS).doesNotContainKey("p3");
    // a delete of what is already gone holds; an update of it does not
    assertThat(answers.get(3)).containsEntry("result", "accepted");
    assertThat(answers.get(4))
        .containsEntry("result", "rejected")
        .containsEntry("message", "This record no longer exists.");
    // a 4xx says what the service said
    assertThat(answers.get(5))
        .containsEntry("result", "rejected")
        .containsEntry("message", "That name is taken");
    // the service not answering: the busy refusal, so the device waits and retries
    assertThat(String.valueOf(answers.get(6).get("error"))).contains("Too many pending requests");
    // a DOWN dataset takes no changes: refused (403)
    assertThat(answers.get(7)).containsEntry("refused", true);
  }

  @Test
  @SuppressWarnings("unchecked")
  void thePackOfAYamlRouteIsItsStructure() {
    var packs =
        withMateu(
            m ->
                List.of(
                    offline(
                        m, OfflineActions.PACK, OfflineActions.PACK_KEY, Map.of("route", "/parts")),
                    offline(
                        m,
                        OfflineActions.PACK,
                        OfflineActions.PACK_KEY,
                        Map.of("route", "/notes"))));
    var parts = packs.get(0);
    assertThat(parts.get("list")).isNotNull();
    assertThat(parts.get("view")).isNotNull();
    assertThat(parts.get("edit")).isNotNull();
    assertThat(parts.get("create")).isNotNull();
    assertThat((List<String>) parts.get("offlineActions"))
        .contains("search", "view", "create", "save", "delete");
    // the listing's columns are what free text searches
    assertThat((List<String>) parts.get("searchable")).containsExactly("code", "name", "category");
    // no record's values in a template: the view is drawn for the template id, never fetched
    var view = JSON.valueToTree(parts.get("view")).toString();
    assertThat(view).contains("__mateu_offline_record__").doesNotContain("Pump");
    assertThat(LIST_CALLS.get()).isZero();
    var notes = packs.get(1);
    assertThat((List<String>) notes.get("searchable")).containsExactly("name");
    assertThat((List<String>) notes.get("offlineActions")).doesNotContain("create", "save");
    assertThat(notes.get("create")).isNull();
  }
}
