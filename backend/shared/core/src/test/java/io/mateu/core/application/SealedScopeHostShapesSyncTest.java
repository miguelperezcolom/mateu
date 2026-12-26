package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.editableview.EditableView;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Inline;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.EmbeddedView;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.PostHydrationHandler;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.Callable;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * The Java half of {@code conformance/lists-in-tabs/host-shapes.json}: what a page fixes for a list
 * it embeds is the server's, however the page comes to be drawn. Python, .NET and TypeScript walk
 * the same shapes; the ones only Java has (a field that produces the list, an {@code EmbeddedView},
 * a page an action returns as an {@code Object}) are held to the same cases.
 */
class SealedScopeHostShapesSyncTest {

  static final ObjectMapper JSON = new ObjectMapper();
  static final Path SPEC = Path.of("../../../conformance/lists-in-tabs/host-shapes.json");

  /** The parent of every call to a store, and what the lists saw once hydrated. */
  static final List<String> STORE = new ArrayList<>();

  static final List<String> HYDRATED = new ArrayList<>();

  public static class Row implements Identifiable {
    public String id = "r1";
    public String name = "row";

    @Override
    public String id() {
      return id;
    }
  }

  public abstract static class OfParent extends AutoCrud<Row> implements PostHydrationHandler {
    String parentId;
    boolean archived;

    @SuppressWarnings("unchecked")
    <T extends OfParent> T of(String parent) {
      parentId = parent;
      return (T) this;
    }

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      HYDRATED.add(String.valueOf(parentId));
    }

    @ListToolbarButton
    public Object showArchived() {
      archived = true;
      return null;
    }

    @Override
    public CrudStore<Row> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Row> findById(String id) {
          return Optional.of(new Row());
        }

        @Override
        public String save(Row row) {
          STORE.add("save " + parentId);
          return row.id;
        }

        @Override
        public List<Row> findAll() {
          STORE.add(parentId + (archived ? " archived" : ""));
          return List.of(new Row());
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  @UI("/shapes/of-record")
  public static class OfRecord extends OfParent {}

  @UI("/shapes/of-section")
  public static class OfSection extends OfParent {}

  @UI("/shapes/held")
  public static class Held extends OfParent {}

  @UI("/shapes/produced")
  public static class Produced extends OfParent {}

  @UI("/shapes/in-view")
  public static class InView extends OfParent {}

  @UI("/shapes/of-returned")
  public static class OfReturned extends OfParent {}

  /** No page of its own: reached only inside an EmbeddedView. */
  public static class Routeless extends OfParent {}

  public static class Parent implements Identifiable {
    public String id = "7";
    public String parentId = "7";
    public String name = "seven";

    @Subresource(context = "parentId")
    public OfRecord list;

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/shapes/parents")
  public static class Parents extends AutoCrud<Parent> {
    @Override
    public CrudStore<Parent> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Parent> findById(String id) {
          return Optional.of(new Parent());
        }

        @Override
        public String save(Parent parent) {
          return parent.id;
        }

        @Override
        public List<Parent> findAll() {
          return List.of(new Parent());
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  public static class Section {
    public String parentId = "7";

    @Subresource(context = "parentId")
    public OfSection list;
  }

  @UI("/shapes/section-page")
  public static class SectionPage {
    public Section section = new Section();
  }

  @UI("/shapes/held-page")
  public static class HeldPage {
    public String title = "held";
    public Held list = new Held().of("7");
  }

  @UI("/shapes/produced-page")
  public static class ProducedPage {
    public String title = "produced";
    public Callable<Produced> list = () -> new Produced().of("7");
  }

  @UI("/shapes/view-page")
  public static class ViewPage implements ComponentTreeSupplier {
    @Override
    public Component component(HttpRequest httpRequest) {
      return VerticalLayout.builder()
          .content(
              List.of(
                  new EmbeddedView(new InView().of("7")),
                  new EmbeddedView(new Routeless().of("7"))))
          .build();
    }
  }

  /** Known to no declaration: an action returns it as an Object. */
  public static class ReturnedPage {
    public String parentId = "7";

    @Subresource(context = "parentId")
    public OfReturned list;
  }

  @UI("/shapes/returning-page")
  public static class ReturningPage {
    public String title = "returning";

    @Button
    public Object open() {
      return new ReturnedPage();
    }
  }

  // ── a list whose rows the server asks another service for ─────────────────────
  @UI("/shapes/proxied")
  @io.mateu.uidl.annotations.RestListing(
      url = "${secret.UPSTREAM}/parents/${state.parentId}/rows",
      proxy = true)
  public static class Proxied extends OfParent {}

  @UI("/shapes/proxied-page")
  public static class ProxiedPage {
    public String title = "proxied";
    public Proxied list = new Proxied().of("7");
  }

  static com.sun.net.httpserver.HttpServer upstream;

  static class Upstream implements io.mateu.uidl.interfaces.SecretsProvider {
    @Override
    public String getSecret(String key) {
      return "UPSTREAM".equals(key) ? "http://127.0.0.1:" + upstream.getAddress().getPort() : null;
    }
  }

  // ── a list both in a tab and under a parent's route ─────────────────────────
  public static class Routed extends OfParent {}

  public static class RoutedHost {
    public String parentId;

    @Subresource(context = "parentId")
    public Routed list;
  }

  public static class Routes implements RouteEntrySupplier {
    @Override
    public List<RouteEntry> routes() {
      return List.of(
          RouteEntry.of("shapes/hosts/:parentId", RoutedHost.class.getName()),
          RouteEntry.of("shapes/by-route/:parentId/rows", Routed.class.getName()));
    }
  }

  // ── an editable view that takes part in its host's save ─────────────────────
  public static class Doc {
    public String number;
  }

  @UI("/shapes/doc-view")
  public static class DocView extends EditableView<Doc, Doc> {
    String parentId;

    @Override
    public Doc view(HttpRequest httpRequest) {
      return new Doc();
    }

    @Override
    public Doc editor(HttpRequest httpRequest) {
      return new Doc();
    }

    @Override
    public void save(HttpRequest httpRequest) {
      STORE.add("doc " + parentId);
    }
  }

  @UI("/shapes/doc-page")
  public static class DocPage {
    public String title = "doc";

    @Inline(participatesInHostSave = true)
    public DocView doc = seeded();

    static DocView seeded() {
      var view = new DocView();
      view.parentId = "7";
      return view;
    }

    @Button
    @io.mateu.uidl.annotations.Action(validationRequired = true)
    public void store() {
      STORE.add("host");
    }
  }

  /** Two islands take part in its save. */
  @UI("/shapes/docs-page")
  public static class DocsPage {
    public String title = "docs";

    @Inline(participatesInHostSave = true)
    public DocView first = DocPage.seeded();

    @Inline(participatesInHostSave = true)
    public DocView second = DocPage.seeded();

    @Button
    @io.mateu.uidl.annotations.Action(validationRequired = true)
    public void store() {
      STORE.add("host");
    }
  }

  record Shape(String page, String type, String action, String inner, Class<?> list) {}

  static final Map<String, Shape> SHAPES =
      Map.of(
          "record", new Shape("/shapes/parents/7", Parents.class.getName(), "", "", OfRecord.class),
          "section", new Shape("/shapes/section-page", null, "", "", OfSection.class),
          "held", new Shape("/shapes/held-page", null, "", "", Held.class),
          "produced", new Shape("/shapes/produced-page", null, "", "", Produced.class),
          "embedded view", new Shape("/shapes/view-page", null, "", "", InView.class),
          "embedded view, no page of its own",
              new Shape("/shapes/view-page", null, "", "", Routeless.class),
          "returned by an action",
              new Shape(
                  "/shapes/returning-page",
                  ReturningPage.class.getName(),
                  "open",
                  "",
                  OfReturned.class));

  static TestMateu mateu;
  static JsonNode spec;

  @BeforeAll
  static void boot() throws IOException {
    spec = JSON.readTree(SPEC.toFile());
    upstream =
        com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/",
        exchange -> {
          STORE.add(exchange.getRequestURI().getRawPath());
          exchange.sendResponseHeaders(200, 2);
          exchange.getResponseBody().write("[]".getBytes());
          exchange.close();
        });
    upstream.start();
    mateu =
        TestMateu.withUisAndBeans(
            List.of(new Routes(), new Upstream()),
            Parents.class,
            SectionPage.class,
            HeldPage.class,
            ProducedPage.class,
            ViewPage.class,
            ReturningPage.class,
            ProxiedPage.class,
            Proxied.class,
            DocPage.class,
            DocsPage.class,
            DocView.class,
            OfRecord.class,
            OfSection.class,
            Held.class,
            Produced.class,
            InView.class,
            OfReturned.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
    upstream.stop(0);
  }

  @BeforeEach
  void clear() {
    STORE.clear();
    HYDRATED.clear();
  }

  static Stream<Arguments> cases() throws IOException {
    var all = JSON.readTree(SPEC.toFile());
    var out = new ArrayList<Arguments>();
    for (var shape : new java.util.TreeSet<>(SHAPES.keySet())) {
      for (var c : all.path("cases")) {
        if (c.path("own").asBoolean() && SHAPES.get(shape).list() == Routeless.class) {
          continue;
        }
        out.add(Arguments.of(shape, c.path("name").asText()));
      }
    }
    return out.stream();
  }

  @Test
  void everySharedShapeIsWalked() {
    spec.path("shapes").fieldNames().forEachRemaining(s -> assertThat(SHAPES).containsKey(s));
  }

  @ParameterizedTest(name = "{0}: {1}")
  @MethodSource("cases")
  void theParentIsThePages(String shape, String name) {
    JsonNode c = null;
    for (var x : spec.path("cases")) if (x.path("name").asText().equals(name)) c = x;
    var s = SHAPES.get(shape);
    var island = islandOf(s);
    var type = s.list().getName();
    var state = (ObjectNode) island.path("initialData").deepCopy();
    assertThat(state.path("parentId").asText()).isEqualTo("7");
    var route = island.path("route").asText();
    var base = route.substring(0, route.indexOf('?'));
    switch (c.path("seal").asText("")) {
      case "stripped" -> {
        route = route.replaceAll("&_seal=[^&]*", "");
        state.remove("_seal");
      }
      case "tampered" -> {
        var seal = state.path("_seal").asText();
        var dot = seal.indexOf('.');
        var changed =
            seal.substring(0, dot + 1)
                + (seal.charAt(dot + 1) == 'A' ? 'B' : 'A')
                + seal.substring(dot + 2);
        route = route.replaceAll("&_seal=[^&]*", "&_seal=" + changed);
        state.put("_seal", changed);
      }
      default -> {}
    }
    if (c.path("own").asBoolean()) {
      route = base;
      state = JSON.createObjectNode();
    }
    state.setAll((ObjectNode) (c.has("state") ? c.path("state").deepCopy() : state));
    clear();
    var sentRoute = route;
    var sent = state;
    if (c.path("refused").asBoolean()) {
      assertThat(ListsInTabsJourneyTest.refused(() -> send(sentRoute, base, type, "search", sent)))
          .isTrue();
      assertThat(STORE).isEmpty();
    } else {
      send(route, base, type, "search", state);
      assertThat(STORE).containsOnly(c.path("parent").asText("null"));
    }
    assertThat(HYDRATED).doesNotContain("8");
  }

  /** What the list's own button changes is the server's word: it lasts, and it is still sealed. */
  @Test
  void aFieldTheListItselfChangesLastsAndCannotBeForged() {
    var island = islandOf(SHAPES.get("held"));
    var type = Held.class.getName();
    var route = island.path("route").asText();
    var state = (ObjectNode) island.path("initialData").deepCopy();
    clear();
    send(route, "/shapes/held", type, "search", state.deepCopy().put("archived", true));
    assertThat(STORE).containsOnly("7");
    merge(state, send(route, "/shapes/held", type, "action-on-row-showArchived", state));
    clear();
    send(route, "/shapes/held", type, "search", state);
    assertThat(STORE).containsOnly("7 archived");
    // on a page of its own too: the seal it is given there opens no island
    var own = JSON.createObjectNode();
    merge(own, send("/shapes/held", "/shapes/held", type, "action-on-row-showArchived", own));
    clear();
    send("/shapes/held", "/shapes/held", type, "search", own);
    assertThat(STORE).containsOnly("null archived");
    var seal = own.path("_seal").asText();
    assertThat(seal).isNotEmpty();
    clear();
    assertThat(
            ListsInTabsJourneyTest.refused(
                () ->
                    send(
                        route.replaceAll("&_seal=[^&]*", "&_seal=" + seal),
                        "/shapes/held",
                        type,
                        "search",
                        own)))
        .isTrue();
    assertThat(STORE).isEmpty();
  }

  @Test
  void thePagesOwnRequestDoesNotSayWhatTheListIsAbout() {
    for (var page : Map.of("held", HeldPage.class, "produced", ProducedPage.class).entrySet()) {
      for (var state : spec.path("pageStates").path("states")) {
        var shape = SHAPES.get(page.getKey());
        var answer =
            send(
                shape.page(),
                shape.page(),
                page.getValue().getName(),
                "",
                (ObjectNode) state.deepCopy());
        assertThat(
                island(answer, shape.list().getName())
                    .path("initialData")
                    .path("parentId")
                    .asText())
            .as(page.getKey() + " " + state)
            .isEqualTo("7");
      }
    }
  }

  @Test
  void aCallTheServerMakesForTheListNamesThePagesParent() {
    var type = Proxied.class.getName();
    var island =
        island(send("/shapes/proxied-page", "_empty", null, "", JSON.createObjectNode()), type);
    var route = island.path("route").asText();
    var state = (ObjectNode) island.path("initialData").deepCopy();
    state.put("parentId", "8");
    var parameters =
        Map.<String, Object>of("_sourceKind", "rows", "_sourceId", "crud", "parentId", "8");
    clear();
    fetch(route, type, state, parameters);
    assertThat(STORE).containsExactly("/parents/7/rows");
    clear();
    state.remove("_seal");
    assertThat(
            ListsInTabsJourneyTest.refused(
                () -> fetch(route.replaceAll("&_seal=[^&]*", ""), type, state, parameters)))
        .isTrue();
    assertThat(STORE).isEmpty();
  }

  private static void fetch(
      String route, String type, ObjectNode state, Map<String, Object> parameters) {
    mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute("/shapes/proxied")
            .serverSideType(type)
            .actionId("__restfetch__")
            .initiatorComponentId("t")
            .componentState(JSON.convertValue(state, Map.class))
            .parameters(parameters)
            .build());
  }

  /** A parent the URL names is the route's to give, also when a page embeds the same list. */
  @Test
  void aListUnderItsParentsRouteKeepsIt() {
    var type = Routed.class.getName();
    var route = "/shapes/by-route/9/rows";
    send(route, route, type, "search", JSON.createObjectNode().put("parentId", "8"));
    assertThat(STORE).containsOnly("9");
  }

  @Test
  void anIslandSavedWithItsHostIsTheHosts() {
    var page = send("/shapes/doc-page", "_empty", null, "", JSON.createObjectNode());
    var island = island(page, DocView.class.getName());
    var posted = (ObjectNode) island.path("initialData").deepCopy();
    posted.put("parentId", "8").put("number", "X1");
    clear();
    var state = JSON.createObjectNode();
    state.putObject("_islands").set("doc", posted);
    send("/shapes/doc-page", "/shapes/doc-page", DocPage.class.getName(), "store", state);
    assertThat(STORE).containsExactly("doc 7", "host");
    clear();
    posted.remove("_seal");
    posted.remove("_embeddedMediator");
    assertThat(
            ListsInTabsJourneyTest.refused(
                () ->
                    send(
                        "/shapes/doc-page",
                        "/shapes/doc-page",
                        DocPage.class.getName(),
                        "store",
                        state)))
        .isTrue();
    assertThat(STORE).isEmpty();
  }

  /** The page is old: nothing is wrong with who asks, and none of its islands is saved. */
  @Test
  void anIslandWithAnExpiredSealAsksToReloadAndSavesNothing() throws Exception {
    var clock =
        Class.forName("io.mateu.core.infra.uploads.UploadTickets").getDeclaredField("clock");
    clock.setAccessible(true);
    var now = (java.time.Clock) clock.get(null);
    var old = send("/shapes/docs-page", "_empty", null, "", JSON.createObjectNode());
    try {
      clock.set(null, java.time.Clock.offset(now, java.time.Duration.ofHours(9)));
      var fresh = send("/shapes/docs-page", "_empty", null, "", JSON.createObjectNode());
      var state = JSON.createObjectNode();
      var islands = state.putObject("_islands");
      islands.set("first", island(fresh, DocView.class.getName()).path("initialData"));
      islands.set("second", island(old, DocView.class.getName()).path("initialData"));
      clear();
      assertThat(
              send(
                      "/shapes/docs-page",
                      "/shapes/docs-page",
                      DocsPage.class.getName(),
                      "store",
                      state)
                  .toString())
          .contains("This page is out of date. Reload it and try again.");
      assertThat(STORE).isEmpty();
      // another list's, expired or not, is still somebody else's
      ((ObjectNode) islands.path("second"))
          .put(
              "_seal",
              island(
                      send("/shapes/section-page", "_empty", null, "", JSON.createObjectNode()),
                      OfSection.class.getName())
                  .path("initialData")
                  .path("_seal")
                  .asText());
      assertThat(
              ListsInTabsJourneyTest.refused(
                  () ->
                      send(
                          "/shapes/docs-page",
                          "/shapes/docs-page",
                          DocsPage.class.getName(),
                          "store",
                          state)))
          .isTrue();
      assertThat(STORE).isEmpty();
      islands.set("second", islands.path("first").deepCopy());
      send("/shapes/docs-page", "/shapes/docs-page", DocsPage.class.getName(), "store", state);
      assertThat(STORE).containsExactly("doc 7", "doc 7", "host");
    } finally {
      clock.set(null, now);
    }
  }

  private static void merge(ObjectNode state, JsonNode answer) {
    answer
        .path("fragments")
        .forEach(
            f -> {
              if (f.path("state") instanceof ObjectNode sent) state.setAll(sent);
            });
  }

  private static JsonNode islandOf(Shape s) {
    var state = JSON.createObjectNode();
    var consumed = "_empty";
    var route = s.page();
    if (s.type() != null) {
      consumed = "record".equals(shapeOf(s)) ? "/shapes/parents" : s.page();
      if ("record".equals(shapeOf(s))) state.put("_componentRoute", "/shapes/parents");
    }
    return island(send(route, consumed, s.type(), s.action(), state), s.list().getName());
  }

  private static String shapeOf(Shape s) {
    return SHAPES.entrySet().stream()
        .filter(e -> e.getValue() == s)
        .findFirst()
        .orElseThrow()
        .getKey();
  }

  private static JsonNode island(JsonNode page, String type) {
    return ListsInTabsJourneyTest.Tab.all(page, "serverSideType", type).stream()
        .filter(n -> n.path("initialData").has("_seal"))
        .findFirst()
        .orElseThrow(() -> new AssertionError("no island of " + type + " in " + page));
  }

  private static JsonNode send(
      String route, String consumed, String type, String action, ObjectNode state) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(consumed)
                .serverSideType(type)
                .actionId(action)
                .initiatorComponentId("t")
                .componentState(JSON.convertValue(state, Map.class))
                .parameters(Map.of())
                .build()));
  }
}
