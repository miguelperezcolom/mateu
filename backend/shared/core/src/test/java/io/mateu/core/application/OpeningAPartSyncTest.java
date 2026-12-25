package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.UISpec;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import io.mateu.uidl.interfaces.PostHydrationHandler;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * A request that names a class to open it is judged as one that runs something on it, and before
 * anything of it is created or read.
 */
class OpeningAPartSyncTest {

  static int reads;

  /** Loads by the id the request says. */
  public static class Loads implements PostHydrationHandler, Identifiable {
    public String id;
    public String told;

    @Override
    public String id() {
      return id;
    }

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      reads++;
      told = "TOLD-" + id;
    }

    @Button
    public void ring() {}
  }

  public static class Row extends Loads {}

  public static class Dialog extends Loads {}

  public static class Nested extends Loads {}

  /** What a lazy tab of the record loads. */
  public static class Lazy extends Loads {}

  public static class InnerRow extends Loads {}

  public static class Inner implements Listing<InnerRow>, Navigable<InnerRow, String> {
    @Override
    public ListingData<InnerRow> search(SearchRequest request, HttpRequest httpRequest) {
      reads++;
      return ListingData.of(new InnerRow());
    }

    @Override
    public InnerRow view(String id, HttpRequest httpRequest) {
      reads++;
      var row = new InnerRow();
      row.id = id;
      row.told = "TOLD-" + id;
      return row;
    }
  }

  public static class Detail extends Loads {
    public Nested nested = new Nested();
    public Lazy lazy = new Lazy();
    @Subresource public Inner inner;

    @Button
    public Dialog open() {
      return new Dialog();
    }
  }

  public abstract static class Lists implements Listing<Row>, Navigable<Detail, String> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(new Row());
    }

    @Override
    public Detail view(String id, HttpRequest httpRequest) {
      return new Detail();
    }
  }

  @UI("/opening")
  public static class Open extends Lists {}

  @UI("/opening")
  @EyesOnly(roles = "boss")
  public static class ByRole extends Lists {}

  /** Another list, open to everybody. */
  @UI("/opening-other")
  public static class Other implements Listing<Other.Its>, Navigable<Other.Its, String> {
    public static class Its implements Identifiable {
      public String id = "7";

      @Override
      public String id() {
        return id;
      }
    }

    @Override
    public ListingData<Its> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(new Its());
    }

    @Override
    public Its view(String id, HttpRequest httpRequest) {
      return new Its();
    }
  }

  /** A page open to everybody that shows them; its file may keep that from somebody. */
  @UI("/opening-holder")
  @UISpec("specs/ui/holder.yaml")
  public static class Holder {
    public Nested nested = new Nested();

    @Button
    public Dialog open() {
      return new Dialog();
    }
  }

  @UI("/opening-routed")
  public static class RoutedHolder {
    public Nested nested = new Nested();

    @Button
    public Dialog open() {
      return new Dialog();
    }
  }

  private static final String SHOWS =
      """
      layout:
        type: VerticalLayout
        content:
          - {type: FormField, id: nested, dataType: string}
          - {type: Button, label: Open, actionId: open}
      """;
  private static final String HIDES =
      """
      layout:
        type: VerticalLayout
        content:
          - {type: FormField, id: nested, dataType: string, eyesOnly: {roles: [boss]}}
          - {type: Button, label: Open, actionId: open}
      actions:
        - {id: open, access: {roles: [boss]}}
      """;

  /** What only a page holds. */
  public static class OfThePage extends Loads {}

  @EyesOnly(roles = "boss")
  public static class OfThePageForTheBoss extends Loads {}

  @UI("/opening-page")
  public static class Page {
    public OfThePage lazy = new OfThePage();
    public OfThePageForTheBoss own = new OfThePageForTheBoss();
  }

  @EyesOnly(roles = "boss")
  public static class ListForTheBoss extends Inner {}

  public abstract static class Holds {
    public OfThePageForTheBoss form = new OfThePageForTheBoss();
    @Subresource public ListForTheBoss list;
  }

  @UI("/opening-by-address")
  public static class ByAddress extends Holds {}

  @UI("/opening-by-role")
  @EyesOnly(roles = "boss")
  public static class ByItsRole extends Holds {}

  /** A page open to everybody, with rows of its own. */
  @UI("/opening-rows")
  public static class WithRows {
    public List<ItsRow> rows = new java.util.ArrayList<>();
  }

  public static class ItsRow {
    public String name;
  }

  @TempDir Path specs;

  private Map<String, Boolean> opened(
      String closedBy, String file, Class<?> holder, List<Class<?>> parts, String role) {
    var routes =
        new StringBuilder(
            "type: Routes\nroutes:\n  - {route: 'opening-none', access: {roles: [boss]}}\n");
    if (closedBy.startsWith("opening")) {
      routes.append("  - {route: '" + closedBy + "', access: {roles: [boss]}}\n");
    }
    if (holder == RoutedHolder.class) {
      routes.append(
          "  - {route: 'opening-bound', layout: holder.yaml, viewModel: '%s'}\n"
              .formatted(holder.getName()));
    }
    SpecsDir.write(specs, Map.of("routes.yaml", routes.toString(), "holder.yaml", file));
    var list = closedBy.equals("role") ? ByRole.class : Open.class;
    var out = new LinkedHashMap<String, Boolean>();
    SpecsDir.over(
        specs,
        cl -> {
          try (var mateu =
              holder == null
                  ? TestMateu.withUis(list, Other.class)
                  : TestMateu.withUis(list, Other.class, holder)) {
            for (var part : parts) {
              for (var action : new String[] {"", null, "ring"}) {
                if ("ring".equals(action) && part == Inner.class) {
                  continue;
                }
                for (var at :
                    List.of(
                        "",
                        "/7",
                        "/opening/7",
                        "/opening-other/7",
                        "/elsewhere",
                        "/_level/Detail/lazy")) {
                  reads = 0;
                  boolean answered;
                  try {
                    mateu.run(
                        RunActionRqDto.builder()
                            .route(at)
                            .consumedRoute("_empty")
                            .serverSideType(part.getName())
                            .actionId(action)
                            .initiatorComponentId("x")
                            .componentState(Map.of("id", "7"))
                            .parameters(Map.of())
                            .build(),
                        TestIdentities.headersWithRoles(role));
                    answered = true;
                  } catch (MateuForbiddenException refused) {
                    answered = false;
                    assertThat(reads).as(part + " " + action + " at " + at).isZero();
                  }
                  out.put(part.getSimpleName() + " " + action + " at " + at, answered);
                }
              }
            }
          }
          return null;
        });
    return out;
  }

  @ParameterizedTest
  @ValueSource(strings = {"nothing", "role", "opening", "opening/:id"})
  void isJudgedAsRunningSomethingOfIt(String closedBy) {
    var parts =
        List.<Class<?>>of(Detail.class, Dialog.class, Nested.class, Lazy.class, Inner.class);
    assertThat(opened(closedBy, SHOWS, null, parts, "boss")).doesNotContainValue(false);
    var staff = opened(closedBy, SHOWS, null, parts, "staff");
    if (closedBy.equals("nothing")) {
      assertThat(staff).doesNotContainValue(false);
    } else {
      assertThat(staff).doesNotContainValue(true);
    }
  }

  @ParameterizedTest
  @CsvSource({"role,true", "role,false", "opening/:id,true", "opening/:id,false"})
  void whatTheFileOfAPageKeepsFromSomebodyIsNotShownToThem(String closedBy, boolean named) {
    var holder = named ? Holder.class : RoutedHolder.class;
    var parts = List.<Class<?>>of(Dialog.class, Nested.class);
    for (var role : List.of("boss", "staff")) {
      var shown = opened(closedBy, SHOWS, holder, parts, role);
      if (closedBy.equals("opening/:id") && role.equals("staff")) {
        shown.keySet().removeIf(way -> way.endsWith(" at /opening/7")); // that address is closed
      }
      assertThat(shown).as("shown, " + role).isNotEmpty().doesNotContainValue(false);
    }
    assertThat(opened(closedBy, HIDES, holder, parts, "boss")).doesNotContainValue(false);
    assertThat(opened(closedBy, HIDES, holder, parts, "staff")).doesNotContainValue(true);
  }

  /** {@code conformance/who-sees-what/opening.json}: the other three servers read it too. */
  @ParameterizedTest
  @CsvSource(
      delimiter = '|',
      value = {
        "held by an open page|nothing",
        "held by a closed page|opening-page",
        "held by a closed page, and registered|opening-page",
        "held by a closed page, with a role of its own|opening-page"
      })
  void whatOnlyAPageHolds(String way, String closedBy) throws Exception {
    var says =
        new com.fasterxml.jackson.databind.ObjectMapper()
            .readTree(Path.of("../../../conformance/who-sees-what/opening.json").toFile())
            .path("java")
            .path(way)
            .asText();
    var parts =
        List.<Class<?>>of(way.endsWith("of its own") ? OfThePageForTheBoss.class : OfThePage.class);
    assertThat(opened(closedBy, SHOWS, Page.class, parts, "boss")).doesNotContainValue(false);
    var staff = opened(closedBy, SHOWS, Page.class, parts, "staff");
    assertThat(says).isIn("the same", "nothing");
    if (says.equals("the same")) {
      assertThat(staff).doesNotContainValue(false);
    } else {
      assertThat(staff).doesNotContainValue(true);
    }
  }

  @ParameterizedTest
  @ValueSource(booleans = {true, false})
  void aRoleOnTheClassClosesWhatAClosedPageHolds(boolean byAddress) {
    var page = byAddress ? ByAddress.class : ByItsRole.class;
    SpecsDir.write(
        specs,
        Map.of(
            "routes.yaml",
            "type: Routes\nroutes:\n  - {route: 'opening-by-address', access: {roles: [boss]}}\n"));
    SpecsDir.over(
        specs,
        cl -> {
          try (var mateu = TestMateu.withUis(page, Other.class)) {
            var form = OfThePageForTheBoss.class;
            var list = ListForTheBoss.class;
            var ownForm = "/_level/" + page.getSimpleName() + "/form";
            var ownList = "/_subresource/" + page.getSimpleName() + "/list";
            // the role holder reads both, where the page has them
            assertThat(asked(mateu, form, ownForm, "", true, "boss")).isEqualTo("read");
            assertThat(asked(mateu, list, ownList, "search", true, "boss")).isEqualTo("read");
            var given = new java.util.ArrayList<String>();
            for (var part : List.<Class<?>>of(form, list)) {
              for (var at :
                  List.of(
                      part == form ? ownForm : ownList,
                      "",
                      "/7",
                      page.getAnnotation(UI.class).value())) {
                for (var action : new String[] {"", null, "ring", "search"}) {
                  for (var id : new boolean[] {true, false}) {
                    given.add(asked(mateu, part, at, action, id, "staff"));
                  }
                }
              }
            }
            assertThat(given).hasSize(64).containsOnly("refused");
          }
          return null;
        });
  }

  private static String asked(
      TestMateu mateu, Class<?> part, String at, String action, boolean id, String role) {
    reads = 0;
    try {
      mateu.run(
          RunActionRqDto.builder()
              .route(at)
              .consumedRoute("_empty")
              .serverSideType(part.getName())
              .actionId(action)
              .initiatorComponentId("x")
              .componentState(id ? Map.of("id", "7") : Map.of())
              .parameters(Map.of())
              .build(),
          TestIdentities.headersWithRoles(role));
      return reads > 0 ? "read" : "answers";
    } catch (MateuForbiddenException refused) {
      return reads > 0 ? "refused, but read" : "refused";
    }
  }

  /** The state of a page may say the class of the rows of a list: not one of a closed list. */
  @ParameterizedTest
  @CsvSource({"nothing,true", "role,false", "opening,false"})
  void theClassOfTheRowsThatTheStateSaysIsJudgedToo(String closedBy, boolean opens) {
    SpecsDir.write(
        specs,
        Map.of(
            "routes.yaml",
            "type: Routes\nroutes:\n  - {route: '%s', access: {roles: [boss]}}\n"
                .formatted(closedBy.equals("opening") ? "opening" : "opening-none")));
    SpecsDir.over(
        specs,
        cl -> {
          try (var mateu =
              TestMateu.withUis(
                  closedBy.equals("role") ? ByRole.class : Open.class, WithRows.class)) {
            io.mateu.core.application.security.WireTypes.emitted(Nested.class.getName());
            assertThat(draws(mateu, null, "staff")).contains("name=null");
            assertThat(draws(mateu, Nested.class, "boss")).contains("told=null");
            assertThat(draws(mateu, Nested.class, "staff").contains("told=null")).isEqualTo(opens);
          }
          return null;
        });
  }

  private static String draws(TestMateu mateu, Class<?> rows, String role) {
    var state = new LinkedHashMap<String, Object>(Map.of("rows", List.of()));
    if (rows != null) {
      state.put("rows_rowClass", rows.getName());
    }
    try {
      return String.valueOf(
          mateu.run(
              RunActionRqDto.builder()
                  .route("/opening-rows")
                  .consumedRoute("_empty")
                  .serverSideType(WithRows.class.getName())
                  .actionId("rows_add")
                  .initiatorComponentId("x")
                  .componentState(state)
                  .parameters(Map.of())
                  .build(),
              TestIdentities.headersWithRoles(role)));
    } catch (MateuForbiddenException refused) {
      return "";
    }
  }
}
