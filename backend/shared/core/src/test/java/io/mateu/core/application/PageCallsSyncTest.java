package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.RestAction;
import io.mateu.uidl.annotations.RestData;
import io.mateu.uidl.annotations.RestOptions;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.PostHydrationHandler;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * The Java half of {@code conformance/lists-in-tabs/page-calls.json}: what the server does on a
 * page's behalf uses the page's checked values, whichever way the page declares it. A request that
 * says something else with no signature of the page is refused: the user reloads the page.
 */
class PageCallsSyncTest {

  static final ObjectMapper JSON = io.mateu.core.infra.WireMapper.shared();
  static final Path SPEC = Path.of("../../../conformance/lists-in-tabs/page-calls.json");
  static final List<String> ASKED = new CopyOnWriteArrayList<>();
  static final List<String> RAN = new CopyOnWriteArrayList<>();
  static final int PORT = 18743;
  static final String URL =
      "http://127.0.0.1:"
          + PORT
          + "/${state.parentId}/${state.status}/${state.note}/${state.section.ref}/${state.extra}";
  static final String OPEN = "state.status == 'open'";

  public static class Section {
    @ReadOnly public String ref = "in";
    public String text = "";
  }

  @UI("/calls/home")
  @RestData(url = URL, proxy = true)
  public static class Calls {
    @ReadOnly public String parentId;
    @ReadOnly public String status = "closed";
    public String note = "";
    public Section section = new Section();

    @RestOptions(url = URL, proxy = true)
    public String option;

    @RestAction(url = URL, method = "GET", proxy = true)
    @Button
    public void call() {}

    @RestAction(
        url = "http://127.0.0.1:" + PORT + "/pay/${state.parentId}",
        body = "{\"id\":\"${state.parentId}\",\"status\":\"${state.status}\"}",
        proxy = true)
    @Button
    public void write() {}

    @Button
    public Object reopen() {
      status = "open";
      return this;
    }

    @Button(enabledWhen = OPEN, disabledReason = "closed")
    public void pay() {
      RAN.add("page");
    }
  }

  public static class Rec implements Identifiable {
    public String id = "1";
    @ReadOnly public String status = "closed";

    @Override
    public String id() {
      return id;
    }

    @ViewToolbarButton(enabledWhen = OPEN, disabledReason = "closed")
    public void pay() {
      RAN.add("record");
    }
  }

  @UI("/calls/records")
  public static class Records extends AutoCrud<Rec> {
    @Override
    public CrudStore<Rec> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Rec> findById(String id) {
          return Optional.of(new Rec());
        }

        @Override
        public List<Rec> findAll() {
          return List.of(new Rec());
        }

        @Override
        public String save(Rec entity) {
          return entity.id;
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  record Trip(String id) {
    static Trip load(String slot) {
      return new Trip("T" + slot);
    }
  }

  @UI("/calls/derived")
  @RestData(
      url = "http://127.0.0.1:" + PORT + "/derived/${state.bookingId}/${state.tripId}",
      proxy = true)
  public static class Derived implements PostHydrationHandler {
    public String slot;
    @ReadOnly public String bookingId;
    @ReadOnly public String tripId;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      if ((bookingId == null || bookingId.isEmpty()) && slot != null) {
        bookingId = Map.of("1", "A", "2", "B").get(slot);
        tripId = Trip.load(slot).id();
      }
    }

    @Button(enabledWhen = "state.bookingId == 'B'", disabledReason = "closed")
    public void pay() {
      RAN.add("derived");
    }
  }

  public static class Routes implements RouteEntrySupplier {
    @Override
    public List<RouteEntry> routes() {
      return List.of(
          RouteEntry.of("calls/page/:parentId", Calls.class.getName()),
          RouteEntry.of("calls/slot/:slot", Derived.class.getName()));
    }
  }

  static TestMateu mateu;
  static HttpServer upstream;

  @BeforeAll
  static void boot() throws IOException {
    upstream =
        HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT), 0);
    upstream.createContext(
        "/",
        exchange -> {
          var sent = new String(exchange.getRequestBody().readAllBytes());
          ASKED.add(exchange.getRequestURI().getPath() + (sent.isEmpty() ? "" : " " + sent));
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, 2);
          exchange.getResponseBody().write("[]".getBytes());
          exchange.close();
        });
    upstream.start();
    mateu =
        TestMateu.withUisAndBeans(List.of(new Routes()), Calls.class, Records.class, Derived.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
    upstream.stop(0);
  }

  @BeforeEach
  void clear() {
    ASKED.clear();
    RAN.clear();
  }

  static Stream<Arguments> cases() throws IOException {
    var calls = JSON.readTree(SPEC.toFile()).path("calls");
    return java.util.stream.StreamSupport.stream(calls.spliterator(), false)
        .flatMap(
            c ->
                Stream.of("data", "options", "action")
                    .flatMap(
                        kind ->
                            Stream.of(false, true)
                                .map(withSeal -> Arguments.of(c, kind, withSeal))));
  }

  @ParameterizedTest(name = "{0} {1} sealed={2}")
  @MethodSource("cases")
  void aProxiedCallIsMadeForWhatThePageSays(JsonNode c, String kind, boolean withSeal) {
    var state = withSeal ? drawn() : JSON.createObjectNode();
    if (c.path("state") instanceof ObjectNode claimed) {
      state.setAll(claimed);
    }
    var parameters = JSON.createObjectNode();
    if (c.path("parameters") instanceof ObjectNode claimed) {
      parameters.setAll(claimed);
    }
    parameters
        .put("_sourceKind", kind)
        .put("_sourceId", kind.equals("options") ? "option" : kind.equals("action") ? "call" : "");
    var query = JSON.convertValue(c.path("query"), Map.class);
    var answer =
        mateu.runWithQuery(
            request("/calls/page/A", null, Calls.class, "__restfetch__", state, parameters),
            query == null ? Map.of() : query);
    var said = JSON.valueToTree(answer).path("messages").path(0).path("text").asText();
    if (said.contains("Reload")) {
      assertThat(withSeal).isFalse();
      assertThat(c.has("state")).isTrue();
      assertThat(ASKED).isEmpty();
      return;
    }
    assertThat(ASKED).containsExactly(c.path("asks").asText());
  }

  @Test
  void aButtonIsEnabledByWhatThePageSays() throws IOException {
    assertThat(JSON.readTree(SPEC.toFile()).path("enabledWhen").path("expression").asText())
        .isEqualTo(OPEN);
    for (var state :
        List.of(
            JSON.createObjectNode().put("status", "open"),
            drawn().put("status", "open"),
            drawn(),
            JSON.createObjectNode())) {
      var answer = send("/calls/page/A", null, Calls.class, "pay", state, JSON.createObjectNode());
      assertThat(answer.path("messages").path(0).path("text").asText())
          .contains(state.size() == 1 ? "Reload" : "closed");
    }
    assertThat(RAN).isEmpty();
    var reopened =
        stateOf(
            send("/calls/page/A", null, Calls.class, "reopen", drawn(), JSON.createObjectNode()));
    assertThat(reopened.path("status").asText()).isEqualTo("open");
    send("/calls/page/A", null, Calls.class, "pay", reopened, JSON.createObjectNode());
    assertThat(RAN).containsExactly("page");
  }

  @Test
  void aWriteIsMadeForWhatThePageSays() {
    var action = JSON.createObjectNode().put("_sourceKind", "action").put("_sourceId", "write");
    var forged = JSON.createObjectNode().put("parentId", "B").put("status", "open");
    send("/calls/page/A", null, Calls.class, "__restfetch__", drawn(), action);
    send(
        "/calls/page/A",
        null,
        Calls.class,
        "__restfetch__",
        (ObjectNode) drawn().setAll(forged),
        action);
    send(
        "/calls/page/A",
        null,
        Calls.class,
        "__restfetch__",
        drawn(),
        (ObjectNode) action.deepCopy().setAll(forged));
    assertThat(ASKED).hasSize(3).containsOnly("/pay/A {\"id\":\"A\",\"status\":\"closed\"}");
  }

  /** What its code changed since it was drawn, nothing signs: refused, never read as it was. */
  @Test
  void aPageOpenedBeforeThisVersionAsksToBeLoadedAgain() {
    var reopened =
        stateOf(
            send("/calls/page/A", null, Calls.class, "reopen", drawn(), JSON.createObjectNode()));
    var old = reopened.deepCopy();
    old.remove("_pageSeal");
    var seal = reopened.path("_pageSeal").asText();
    var forged = reopened.deepCopy().put("_pageSeal", seal.substring(0, seal.length() - 2) + "xx");
    var data = JSON.createObjectNode().put("_sourceKind", "data");
    for (var state : List.of(old, forged)) {
      for (var asked :
          List.of(
              send("/calls/page/A", null, Calls.class, "pay", state, JSON.createObjectNode()),
              send("/calls/page/A", null, Calls.class, "__restfetch__", state, data))) {
        assertThat(asked.path("messages").path(0).path("text").asText()).contains("Reload");
      }
    }
    assertThat(ASKED).isEmpty();
    assertThat(RAN).isEmpty();
  }

  static Stream<JsonNode> derived() throws IOException {
    var requests = JSON.readTree(SPEC.toFile()).path("derived").path("requests");
    return java.util.stream.StreamSupport.stream(requests.spliterator(), false);
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("derived")
  void whatAPagesCodeDerivesFromItsAddressIsOfThatAddress(JsonNode c) throws IOException {
    var state = c.path("drawn").asBoolean() ? stateOf(slot("", null, null)) : null;
    state = state == null ? JSON.createObjectNode() : state;
    if (!c.path("token").asBoolean()) {
      state.remove("_pageSeal");
    }
    state.setAll((ObjectNode) c.path("state"));
    var answer = slot("__restfetch__", state, JSON.createObjectNode().put("_sourceKind", "data"));
    if (ASKED.isEmpty()) {
      assertThat(answer.path("messages").path(0).path("text").asText()).contains("Reload");
    } else {
      assertThat(ASKED)
          .containsExactly(JSON.readTree(SPEC.toFile()).path("derived").path("asks").asText());
    }
    slot("pay", state, null);
    assertThat(RAN).isEmpty();
  }

  private static JsonNode slot(String action, ObjectNode state, ObjectNode parameters) {
    return send(
        "/calls/slot/1",
        null,
        Derived.class,
        action,
        state == null ? JSON.createObjectNode() : state,
        parameters == null ? JSON.createObjectNode() : parameters);
  }

  private static ObjectNode drawn() {
    return stateOf(
        send(
            "/calls/page/A",
            null,
            Calls.class,
            "",
            JSON.createObjectNode(),
            JSON.createObjectNode()));
  }

  private static ObjectNode stateOf(JsonNode answer) {
    var state = JSON.createObjectNode();
    for (var fragment : answer.path("fragments")) {
      if (fragment.path("state") instanceof ObjectNode sent) {
        state.setAll(sent);
      }
    }
    return state;
  }

  @SuppressWarnings("unchecked")
  private static JsonNode send(
      String route,
      String consumed,
      Class<?> type,
      String action,
      ObjectNode state,
      ObjectNode parameters) {
    return JSON.valueToTree(mateu.run(request(route, consumed, type, action, state, parameters)));
  }

  @SuppressWarnings("unchecked")
  private static RunActionRqDto request(
      String route,
      String consumed,
      Class<?> type,
      String action,
      ObjectNode state,
      ObjectNode parameters) {
    return RunActionRqDto.builder()
        .route(route)
        .consumedRoute(consumed == null ? route : consumed)
        .serverSideType(type.getName())
        .actionId(action)
        .initiatorComponentId("t")
        .componentState(JSON.convertValue(state, Map.class))
        .parameters(JSON.convertValue(parameters, Map.class))
        .build();
  }
}
