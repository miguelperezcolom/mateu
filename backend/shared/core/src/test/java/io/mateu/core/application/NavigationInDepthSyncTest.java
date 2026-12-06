package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.application.runaction.RouteParamsData;
import io.mateu.core.application.runaction.RouteRegistry;
import io.mateu.core.application.runaction.RouteTrail;
import io.mateu.core.infra.TemplateInterpolator;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.AppDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Level;
import io.mateu.uidl.annotations.LevelKind;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.fluent.AppVariant;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import java.io.IOException;
import java.net.URL;
import java.net.URLClassLoader;
import java.util.Enumeration;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/**
 * Navigating datasets in depth, phase 1 ({@code design/navigation-in-depth.md}):
 *
 * <ul>
 *   <li>{@code display: page | slot} on a child route — a {@code page} child is its own page (a
 *       level the user drills into) even under an {@code @App(TABS)} record master, and is never
 *       one of the master's tabs; without it nothing that exists changes;
 *   <li>the {@code route} scope — the path parameters of EVERY level travel in each drawn view's
 *       data ({@code _routeParams}) and resolve {@code ${route.x}} in server-side templates;
 *   <li>relative row routes — a bare {@code rowRoute} whose reading under the route on screen is a
 *       declared route goes to the wire as {@code ./…}; any other keeps its old meaning.
 * </ul>
 */
class NavigationInDepthSyncTest {

  private static final ObjectMapper JSON =
      new ObjectMapper()
          .registerModule(new JavaTimeModule())
          .disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);

  // ── YAML: a three-level path of definition-only pages ───────────────────────────────────────

  /** Serves {@code specs/ui/**} from the fixture directory; everything else from the parent. */
  static final class SpecsOverlay extends ClassLoader {
    private final URLClassLoader specs;

    SpecsOverlay(ClassLoader parent) {
      super(parent);
      URL root = NavigationInDepthSyncTest.class.getResource("/navigation-in-depth/");
      this.specs = new URLClassLoader(new URL[] {root}, null);
    }

    private static boolean isSpec(String name) {
      return name.startsWith("specs/ui") || name.startsWith("/specs/ui");
    }

    @Override
    public URL getResource(String name) {
      return isSpec(name) ? specs.getResource(name) : super.getResource(name);
    }

    @Override
    public Enumeration<URL> getResources(String name) throws IOException {
      return isSpec(name) ? specs.getResources(name) : super.getResources(name);
    }
  }

  private static <T> T overFixture(Function<ClassLoader, T> body) {
    var thread = Thread.currentThread();
    var previous = thread.getContextClassLoader();
    thread.setContextClassLoader(
        new SpecsOverlay(NavigationInDepthSyncTest.class.getClassLoader()));
    try {
      return body.apply(thread.getContextClassLoader());
    } finally {
      thread.setContextClassLoader(previous);
    }
  }

  private static JsonNode yamlLoad(String route) {
    return overFixture(
        cl -> {
          try (var mateu = TestMateu.withUis()) {
            UIIncrementDto increment =
                mateu.run(
                    RunActionRqDto.builder()
                        .route(route)
                        .consumedRoute("_empty")
                        .actionId("")
                        .build());
            return JSON.valueToTree(increment);
          }
        });
  }

  private static JsonNode routeParamsOf(JsonNode wire) {
    for (var fragment : wire.path("fragments")) {
      var params = fragment.path("data").path(RouteParamsData.KEY);
      if (!params.isMissingNode()) {
        return params;
      }
    }
    return null;
  }

  private static List<String> rowRoutesOf(JsonNode wire) {
    return wire.findValues("rowRoute").stream().map(JsonNode::asText).toList();
  }

  @Test
  void theAuthoredDisplayIsReadOffRoutesYaml() {
    var table = overFixture(cl -> new RouteRegistry().authoredFrom(cl));
    assertThat(table.match("nid/customers/acme/orders").orElseThrow().entry().display())
        .isEqualTo("page");
    assertThat(table.match("nid/customers/acme").orElseThrow().entry().display()).isNull();
  }

  @Test
  void aDeepPageCarriesThePathParametersOfEveryLevel() {
    var wire = yamlLoad("/nid/customers/acme/orders/1234/lines/3");
    var params = routeParamsOf(wire);
    assertThat(params).isNotNull();
    assertThat(params.path("customerId").asText()).isEqualTo("acme");
    assertThat(params.path("orderId").asText()).isEqualTo("1234");
    assertThat(params.path("lineId").asText()).isEqualTo("3");
    assertThat(wire.toString()).contains("Line ${route.lineId} of order ${route.orderId}");
  }

  @Test
  void theWindowIsNamedFromTheRouteScope() {
    var wire = yamlLoad("/nid/customers/acme/orders/1234");
    assertThat(wire.findValues("data").stream().map(JsonNode::asText))
        .as("the window title, resolved from ${route.orderId} on the very first load")
        .contains("Order 1234");
  }

  @Test
  void aRouteWithoutParametersCarriesNoRouteScope() {
    assertThat(routeParamsOf(yamlLoad("/nid/customers"))).isNull();
  }

  @Test
  void aBareRowRouteThatNamesALevelBelowBecomesRelative() {
    // on /nid/customers/acme, `orders/${row.id}` reads as nid/customers/acme/orders/:orderId
    assertThat(rowRoutesOf(yamlLoad("/nid/customers/acme"))).containsExactly("./orders/${row.id}");
  }

  @Test
  void aBareRowRouteWithNoSuchLevelKeepsItsMeaning() {
    // `products/${row.id}` names no route under the order: it stays a route from the mount root
    assertThat(rowRoutesOf(yamlLoad("/nid/customers/acme/orders/1234")))
        .containsExactly("./lines/${row.id}", "products/${row.id}");
    // and the top-level listing's own `nid/customers/${row.id}` is unchanged too
    assertThat(rowRoutesOf(yamlLoad("/nid/customers"))).containsExactly("nid/customers/${row.id}");
  }

  @Test
  void anExplicitlyRelativeRowRouteTravelsAsWritten() {
    assertThat(rowRoutesOf(yamlLoad("/nid/customers/acme/orders"))).containsExactly("./${row.id}");
  }

  // ── phase 2: the trail ──────────────────────────────────────────────────────────────────────

  private static JsonNode trailOf(JsonNode wire) {
    for (var fragment : wire.path("fragments")) {
      var trail = fragment.path("data").path(RouteTrail.KEY);
      if (!trail.isMissingNode()) {
        return trail;
      }
    }
    return null;
  }

  private static List<String> crumbs(JsonNode trail) {
    var out = new java.util.ArrayList<String>();
    trail.forEach(
        level ->
            out.add(
                level.path("route").asText()
                    + " | "
                    + (level.has("label") ? level.path("label").asText() : "<none>")
                    + " | "
                    + level.path("kind").asText()));
    return out;
  }

  @Test
  void aDeepPageCarriesTheTrailOfEveryLevel() {
    var trail = trailOf(yamlLoad("/nid/customers/acme/orders/1234/lines/3"));
    assertThat(trail).isNotNull();
    assertThat(crumbs(trail))
        .containsExactly(
            "/nid/customers | Customers | collection",
            // `${data.customer.name}` is not cheap on a deep link: the client fills it
            "/nid/customers/acme | <none> | record",
            "/nid/customers/acme/orders | Orders of acme | collection",
            "/nid/customers/acme/orders/1234 | Order 1234 | record",
            "/nid/customers/acme/orders/1234/lines/3 | Line 3 of 1234 | record");
  }

  @Test
  void aTopLevelRouteCarriesNoTrail() {
    assertThat(trailOf(yamlLoad("/nid/customers"))).isNull();
  }

  @Test
  void aLabelIsFilledOnlyFromTheRouteScope() {
    assertThat(RouteTrail.labelOf("Order ${route.orderId}", Map.of("orderId", "7")))
        .isEqualTo("Order 7");
    assertThat(RouteTrail.labelOf("${ route.a }-${route.b}", Map.of("a", "1", "b", "2")))
        .isEqualTo("1-2");
    assertThat(RouteTrail.labelOf("${data.customer.name}", Map.of())).isNull();
    assertThat(RouteTrail.labelOf("Order ${route.missing}", Map.of())).isNull();
    assertThat(RouteTrail.labelOf("Orders", Map.of())).isEqualTo("Orders");
    assertThat(RouteTrail.labelOf("  ", Map.of())).isNull();
    assertThat(RouteTrail.segmentLabel("a/sales-orders")).isEqualTo("Sales orders");
    assertThat(RouteTrail.segmentLabel("a/:id")).isNull();
  }

  @Test
  void theAuthoredTitleAndKindAreReadOffRoutesYaml() {
    var table = overFixture(cl -> new RouteRegistry().authoredFrom(cl));
    var customer = table.match("nid/customers/acme").orElseThrow().entry();
    assertThat(customer.title()).isEqualTo("${data.customer.name}");
    assertThat(customer.levelKindOrInferred()).isEqualTo("record");
    assertThat(table.match("nid/customers").orElseThrow().entry().levelKindOrInferred())
        .isEqualTo("collection");
    var declared = RouteEntry.builder().route("x/:id").kind("Collection").build();
    assertThat(declared.levelKindOrInferred()).isEqualTo("collection");
  }

  // ── code-authored: display: page under an App(TABS) master ──────────────────────────────────

  @Nested
  class UnderATabsMaster {

    @Title("Shipments")
    public static class Shipments {
      public String customerId;
    }

    @Title("Shipment")
    public static class Shipment {
      public String customerId;
      public String shipmentId;
    }

    @Title("Notes")
    @Level(LevelKind.RECORD)
    public static class Notes {
      public String customerId;
    }

    @App(AppVariant.TABS)
    public static class Master {
      public String customerId;
    }

    @UI("/_nidt")
    @Title("Nidt")
    public static class Home {
      @Menu String customers = "/_nidt/customers/7";
    }

    public static class Routes implements RouteEntrySupplier {
      @Override
      public List<RouteEntry> routes() {
        return List.of(
            new RouteEntry(
                "_nidt/customers/:customerId",
                null,
                Master.class.getName(),
                null,
                null,
                null,
                List.of(
                    RouteEntry.of("notes", Notes.class.getName()),
                    RouteEntry.builder()
                        .route("shipments")
                        .viewModel(Shipments.class.getName())
                        .display("page")
                        .children(List.of(RouteEntry.of(":shipmentId", Shipment.class.getName())))
                        .build())));
      }
    }

    private UIIncrementDto load(TestMateu mateu, String route, String consumed, Class<?> type) {
      return mateu.run(
          RunActionRqDto.builder()
              .route(route)
              .consumedRoute(consumed)
              .serverSideType(type == null ? null : type.getName())
              .actionId("")
              .initiatorComponentId("ux")
              .componentState(Map.of())
              .parameters(Map.of())
              .build());
    }

    private AppDto appOf(UIIncrementDto increment) {
      return FullSyncPipelineTest.findMetadata(
          increment.fragments().get(0).component(), AppDto.class);
    }

    @Test
    void aPageChildIsNotOneOfTheMastersTabs() {
      try (var mateu = TestMateu.withUisAndBeans(List.of(new Routes()), Home.class)) {
        var app = appOf(load(mateu, "/_nidt/customers/7", "", Master.class));
        assertThat(app.menu())
            .extracting(option -> option.route())
            .containsExactly("/_nidt/customers/7/notes");
      }
    }

    @Test
    void aSlotChildStillRendersInTheMaster() {
      try (var mateu = TestMateu.withUisAndBeans(List.of(new Routes()), Home.class)) {
        var app = appOf(load(mateu, "/_nidt/customers/7/notes", "_empty", null));
        assertThat(app.homeServerSideType()).isEqualTo(Master.class.getName());
      }
    }

    @Test
    void aDeepLinkToAPageChildAndItsRecordsSkipsTheMaster() {
      try (var mateu = TestMateu.withUisAndBeans(List.of(new Routes()), Home.class)) {
        for (var route :
            List.of("/_nidt/customers/7/shipments", "/_nidt/customers/7/shipments/9")) {
          var wire = JSON.valueToTree(load(mateu, route, "_empty", null)).toString();
          assertThat(wire).as(route).doesNotContain(Master.class.getName());
        }
        var record =
            JSON.valueToTree(load(mateu, "/_nidt/customers/7/shipments/9", "_empty", null));
        var params = routeParamsOf(record);
        assertThat(params).isNotNull();
        assertThat(params.path("customerId").asText()).isEqualTo("7");
        assertThat(params.path("shipmentId").asText()).isEqualTo("9");
        // the trail names a level by its view model's @Title (Master has none: a record the
        // client names from what it saw)
        assertThat(crumbs(trailOf(record)))
            .containsExactly(
                "/_nidt/customers/7 | <none> | record",
                "/_nidt/customers/7/shipments | Shipments | collection",
                "/_nidt/customers/7/shipments/9 | Shipment | record");
      }
    }

    @Test
    void aViewModelDeclaresItsLevelKind() {
      try (var mateu = TestMateu.withUisAndBeans(List.of(new Routes()), Home.class)) {
        var wire = JSON.valueToTree(load(mateu, "/_nidt/customers/7/notes", "_empty", null));
        assertThat(crumbs(trailOf(wire))).contains("/_nidt/customers/7/notes | Notes | record");
      }
    }
  }

  // ── phase 5: a GeneralOverview as a level of a trail hands its records to the switcher ───────

  @Nested
  class GeneralOverviewAsALevel {

    @Title("Units")
    @Level(LevelKind.COLLECTION)
    public static class Units {}

    public static class UnitOverview extends GeneralOverviewSyncTest.RequisitionOverview {}

    @UI("/_nidgo")
    @Title("Nidgo")
    public static class Home {
      @Menu String units = "/_nidgo/units";
    }

    public static class Routes implements RouteEntrySupplier {
      @Override
      public List<RouteEntry> routes() {
        return List.of(
            RouteEntry.builder()
                .route("_nidgo/units")
                .viewModel(Units.class.getName())
                .children(
                    List.of(
                        RouteEntry.builder()
                            .route("overview")
                            .viewModel(UnitOverview.class.getName())
                            .display("page")
                            .kind("record")
                            .build()))
                .build());
      }
    }

    private JsonNode load(TestMateu mateu, String route) {
      return JSON.valueToTree(
          mateu.run(
              RunActionRqDto.builder()
                  .route(route)
                  .consumedRoute("")
                  .serverSideType(UnitOverview.class.getName())
                  .actionId("")
                  .initiatorComponentId("ux")
                  .componentState(Map.of())
                  .parameters(Map.of())
                  .build()));
    }

    @Test
    void itsRecordsBecomeTheSiblingsOfItsLevelAndItsOwnSwitcherIsNotDrawn() {
      try (var mateu = TestMateu.withUisAndBeans(List.of(new Routes()), Home.class)) {
        var wire = load(mateu, "/_nidgo/units/overview?record=r2");
        var trail = trailOf(wire);
        assertThat(trail).isNotNull();
        var level = trail.get(trail.size() - 1);
        assertThat(level.path("route").asText()).isEqualTo("/_nidgo/units/overview");
        var siblings = new java.util.ArrayList<String>();
        level
            .path("siblings")
            .forEach(
                sibling ->
                    siblings.add(
                        sibling.path("route").asText() + " | " + sibling.path("label").asText()));
        assertThat(siblings)
            .containsExactly(
                "/_nidgo/units/overview?record=r1 | Requisition 204",
                "/_nidgo/units/overview?record=r2 | Requisition 205");
        // the breadcrumb's switcher replaces the page's own: no `record` field is drawn
        assertThat(wire.toString()).doesNotContain("\"fieldId\":\"record\"");
        // the selection still comes from the URL
        assertThat(wire.toString()).contains("Vision Services");
      }
    }
  }

  // ── server-side templates: the route scope on the proxied leg ───────────────────────────────

  @Test
  void aProxiedUrlReadsTheRouteScope() {
    var url =
        TemplateInterpolator.interpolateUrl(
            "https://api.example.com/customers/${route.customerId}/orders?from=${route.orderId ?? 0}",
            Map.of(),
            Map.of("customerId", "a b"),
            key -> null);
    assertThat(url).isEqualTo("https://api.example.com/customers/a%20b/orders?from=0");
  }

  @Test
  void theStateKeepsWorkingNextToTheRouteScope() {
    var text =
        TemplateInterpolator.interpolate(
            "${state.id}-${route.id}",
            Map.of("id", "field"),
            Map.of("id", "route"),
            key -> null,
            java.util.function.UnaryOperator.identity());
    assertThat(text).isEqualTo("field-route");
  }

  @Test
  void aRouteValueCannotChooseTheOrigin() {
    assertThatThrownBy(
            () ->
                TemplateInterpolator.interpolateUrl(
                    "${route.host}/x", Map.of(), Map.of("host", "https://evil"), key -> null))
        .isInstanceOf(IllegalArgumentException.class);
  }
}
