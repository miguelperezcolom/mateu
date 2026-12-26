package com.example.deferred;

import static io.restassured.RestAssured.given;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.integrationtests.AdapterParityITFoundation;
import io.restassured.RestAssured;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.annotation.DirtiesContext;

/**
 * What loads after the page, over HTTP: the part with the caller's roles, the pages drawn from a
 * definition, and the saves refused while a part is blank for its user. The same rules as the
 * core's own suites ({@code LoadLocksTest}, {@code FrameworkSavesLoadTest}).
 */
@DirtiesContext
@SpringBootTest(webEnvironment = RANDOM_PORT, classes = DeferredApp.class)
class DeferredPartsIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String REFUSAL =
      "person isn't available to you, so this can't be saved. Cancel to leave without saving.";

  @LocalServerPort Integer port;

  @BeforeEach
  void setUp() {
    RestAssured.port = port;
    System.setProperty("mateu.self-base-url", "http://127.0.0.1:" + port);
    DeferredApp.SAVED.clear();
  }

  @AfterEach
  void forget() {
    System.clearProperty("mateu.self-base-url");
  }

  private static String post(
      String ui,
      String route,
      String consumed,
      Class<?> type,
      String action,
      Map<String, Object> state,
      Map<String, Object> parameters,
      String roles) {
    return post(ui, route, consumed, type, action, state, parameters, roles, "test/1 loads/1");
  }

  private static String post(
      String ui,
      String route,
      String consumed,
      Class<?> type,
      String action,
      Map<String, Object> state,
      Map<String, Object> parameters,
      String roles,
      String renderer) {
    var body = new HashMap<String, Object>();
    body.put("route", route);
    body.put("consumedRoute", consumed);
    body.put("actionId", action);
    body.put("componentState", state);
    body.put("parameters", parameters);
    body.put("appState", Map.of());
    if (type != null) {
      body.put("serverSideType", type.getName());
    }
    try {
      var request = given().header(AdapterParityITFoundation.PARITY_ROLES_HEADER, roles);
      return (renderer == null ? request : request.header("X-Mateu-Renderer", renderer))
          .contentType("application/json")
          .body(JSON.writeValueAsString(body))
          .post(ui + "/mateu/v3/sync/_no_route")
          .asString();
    } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
      throw new IllegalStateException(e);
    }
  }

  private static final Map<String, Object> TYPED = Map.of("id", "G-1", "notes", "typed");

  @ParameterizedTest
  @CsvSource({
    "GuestPage, /guest-page, '', save, page",
    "GuestCrud, /guests, /G-1/edit, save, store",
    "GuestCrud, /guests, /new, create, store",
    "GuestDrawer, /guests-drawer, '', save, store",
    "GuestDrawer, /guests-drawer, '', create, store",
    "GuestView, /guest-view, /edit, save, view"
  })
  void aFormWithABlankPartIsNotSaved(
      String page, String ui, String path, String action, String saved) throws Exception {
    var type = Class.forName("com.example.deferred." + page);
    Map<String, Object> typed =
        "create".equals(action) ? Map.of("id", "G-2", "notes", "typed") : TYPED;
    Map<String, Object> parameters = Map.of("initiatorState", typed);
    assertThat(post(ui, ui + path, ui, type, action, typed, parameters, "guest")).contains(REFUSAL);
    assertThat(DeferredApp.SAVED).isEmpty();
    var answer = post(ui, ui + path, ui, type, action, typed, parameters, "editor");
    assertThat(answer).doesNotContain("isn't available to you");
    assertThat(DeferredApp.SAVED).as(answer).isEqualTo(List.of(saved));
    // a renderer that does not load parts later was given a notice instead of the form
    DeferredApp.SAVED.clear();
    for (var renderer : new String[] {null, "other/1 wire/3.0"}) {
      assertThat(post(ui, ui + path, ui, type, action, typed, parameters, "editor", renderer))
          .contains("This part isn't available in this version of the app yet.");
    }
    assertThat(DeferredApp.SAVED).isEmpty();
  }

  @Test
  void aBlankPartInAPostedIslandKeepsItsHostFromSaving() {
    Map<String, Object> state = Map.of("title", "x", "_islands", Map.of("guest", TYPED));
    assertThat(
            post(
                "/guest-host",
                "/guest-host",
                "",
                GuestHost.class,
                "save",
                state,
                Map.of(),
                "guest"))
        .contains(REFUSAL);
    assertThat(DeferredApp.SAVED).isEmpty();
    post("/guest-host", "/guest-host", "", GuestHost.class, "save", state, Map.of(), "editor");
    assertThat(DeferredApp.SAVED).containsExactly("view", "host");
  }

  private static String definition(
      String page, String action, Map<String, Object> p, String roles) {
    return post("/deferred-yaml", "/" + page, "/deferred-yaml", null, action, Map.of(), p, roles);
  }

  @Test
  void aDefinitionPageWithAPartIsWrappedAndAsksTheServer() {
    assertThat(definition("loaded", "", Map.of(), "guest"))
        .contains("\"type\":\"ServerSide\"")
        .contains("__restfetch__")
        .contains("\"id\":\"guest\"")
        .doesNotContain("\"id\":\"card\"");
    assertThat(definition("loaded", "", Map.of(), "editor")).contains("\"id\":\"card\"");
    assertThat(definition("bare", "", Map.of(), "guest"))
        .contains("YAML parity page")
        .doesNotContain("__restfetch__");
  }

  @Test
  void aDefinitionsPartIsAskedForWithTheCallersRoles() {
    Map<String, Object> guest = Map.of("_sourceKind", "part", "_sourceId", "guest");
    Map<String, Object> card = Map.of("_sourceKind", "part", "_sourceId", "card");
    assertThat(definition("loaded", "__restfetch__", guest, "guest")).contains("\"found\":true");
    assertThat(definition("loaded", "__restfetch__", card, "guest"))
        .contains("\"reason\":\"refused\"")
        .doesNotContain("4111");
    assertThat(definition("loaded", "__restfetch__", card, "editor")).contains("4111");
  }
}
