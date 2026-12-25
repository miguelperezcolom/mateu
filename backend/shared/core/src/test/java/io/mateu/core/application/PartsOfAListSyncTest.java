package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.JsonSerializer;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Composition;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.RestOptions;
import io.mateu.uidl.annotations.Searchable;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.CompositionCrudStore;
import io.mateu.uidl.interfaces.Creatable;
import io.mateu.uidl.interfaces.Editable;
import io.mateu.uidl.interfaces.Filterable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;
import io.mateu.uidl.interfaces.Named;
import io.mateu.uidl.interfaces.Navigable;
import io.mateu.uidl.interfaces.SelectedItem;
import io.mateu.uidl.interfaces.Selector;
import java.io.File;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * {@code conformance/who-sees-what/parts.json}: the classes a list declares go with that list.
 * .NET, Python and TypeScript run the same table.
 */
class PartsOfAListSyncTest {

  private static final int PORT = 18935;
  private static final String SOURCE = "http://127.0.0.1:" + PORT;
  private static final List<String> DID = Collections.synchronizedList(new ArrayList<>());

  public abstract static class Piece implements Identifiable {
    public String id = "7";

    @RestOptions(url = SOURCE + "/countries", proxy = true)
    public String country;

    @Lookup(search = Towns.class)
    public String town;

    @Override
    public String id() {
      return id;
    }

    @Button
    public void ring() {
      DID.add("ring");
    }
  }

  /** What a lookup field asks, with a button and options of its own. */
  public abstract static class Places extends Piece implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(
        String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
      return ListingData.of(new Option("7", "SEVEN"));
    }
  }

  public static class Towns extends Places {}

  public static class Cities extends Places {}

  public static class Detail extends Piece {
    @Lookup(search = Cities.class)
    public String city;

    @Button
    public Opened open() {
      return new Opened();
    }

    @Button
    public Object ask() {
      return new Untold();
    }

    @Button
    public Object askTheBoss() {
      return new UntoldForTheBoss();
    }

    @Button
    public Object start() {
      return new UntoldSteps();
    }

    @Button
    public Object startAsTheBoss() {
      return new UntoldStepsForTheBoss();
    }

    public Part part = new Part();
    public List<Line> lines = List.of(new Line());
    public Shared shared = new Shared();
    public Kept kept = new Kept();
    public Inner inner = new Inner();

    // nothing but the annotation says which class these are of
    @Composition(
        targetClass = Composed.class,
        repositoryClass = CompositionCrudStore.class,
        foreignKeyField = "detail")
    public List<Object> composed;

    @Searchable(selector = Choice.class)
    public String chosen;

    @Searchable(selector = Usual.class)
    public String usual;
  }

  /** Only a button of the detail opens it, and the method says so. */
  public static class Opened extends Piece {}

  /** Only a button of the detail opens it, and the method returns an Object. */
  public static class Untold extends Piece {}

  @EyesOnly(roles = "boss")
  public static class UntoldForTheBoss extends Piece {}

  public static class Step implements WizardStep {
    public String note;
  }

  public static class UntoldSteps extends Wizard {
    public Step first = new Step();

    @WizardCompletionAction
    public Message finish() {
      DID.add("finish");
      return new Message("done");
    }
  }

  @EyesOnly(roles = "boss")
  public static class UntoldStepsForTheBoss extends UntoldSteps {}

  public static class Part extends Piece {
    public Deep deep = new Deep();
  }

  public static class Deep extends Piece {
    public Part back;
  }

  public static class Line extends Piece {}

  public static class Shared extends Piece {}

  public static class Kept extends Piece {}

  public static class Composed extends Piece implements Named {
    @Override
    public String name() {
      return "composed";
    }
  }

  public static class InnerRow extends Piece {}

  public static class SelectorRow extends Piece {}

  public static class Inner implements Listing<InnerRow> {
    @Override
    public ListingData<InnerRow> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(named(new InnerRow()));
    }
  }

  public abstract static class Choices implements Listing<SelectorRow>, Selector<String> {
    @Override
    public ListingData<SelectorRow> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(named(new SelectorRow()));
    }

    @Override
    public SelectedItem<String> selected(HttpRequest httpRequest) {
      return new SelectedItem<>("7", "SEVEN");
    }

    @Override
    public String fieldId() {
      return "chosen";
    }

    @Override
    public Selector withFieldId(String name) {
      return this;
    }
  }

  public static class Choice extends Choices {}

  public static class UsualRow extends Piece {}

  public static class Usual implements Listing<UsualRow>, Selector<String> {
    @Override
    public ListingData<UsualRow> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(named(new UsualRow()));
    }

    @Override
    public SelectedItem<String> selected(HttpRequest httpRequest) {
      return new SelectedItem<>("7", "SEVEN");
    }

    @Override
    public String fieldId() {
      return "usual";
    }

    @Override
    public Selector withFieldId(String name) {
      return this;
    }
  }

  private static <T extends Piece> T named(T row) {
    row.country = "SEVEN";
    return row;
  }

  public static class Editor extends Piece {}

  public static class Form extends Piece {}

  public static class Row extends Piece {}

  public static class Filters extends Piece {
    public Range range = new Range();
  }

  public static class Range extends Piece {}

  /** What the lists below declare is declared here, one interface further up. */
  public interface Opens extends Navigable<Detail, String>, Editable<Editor, String> {}

  public abstract static class Lists
      implements Listing<Row>, Filterable<Filters>, Opens, Creatable<Form, String> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(new Row());
    }

    @Override
    public Detail view(String id, HttpRequest httpRequest) {
      return new Detail();
    }

    @Override
    public Editor edit(String id, HttpRequest httpRequest) {
      return new Editor();
    }

    @Override
    public String save(HttpRequest httpRequest) {
      return "7";
    }

    @Override
    public Form creationForm(HttpRequest httpRequest) {
      return new Form();
    }

    @Override
    public String create(HttpRequest httpRequest) {
      return "7";
    }
  }

  @UI("/parts-open")
  public static class Open extends Lists {}

  @UI("/parts-role")
  @EyesOnly(roles = "boss")
  public static class ByRole extends Lists {}

  @UI("/parts-address")
  public static class ByAddress extends Lists {}

  @UI("/parts-record")
  public static class ByRecord extends Lists {}

  @UI("/parts-new")
  public static class ForNew extends Lists {}

  @UI("/parts-anyone")
  public static class Anyone {
    public Shared shared = new Shared();

    @Searchable(selector = Usual.class)
    public String usual;
  }

  @UI("/parts-kept")
  public static class KeptPage {
    public Kept kept = new Kept();
  }

  @UI("/parts-app")
  @App
  public static class PartsApp {
    @Menu String home = "/";
  }

  private static final Map<String, Class<?>> LISTS = new LinkedHashMap<>();
  private static final Map<String, Class<?>> PARTS = new LinkedHashMap<>();

  static {
    LISTS.put("nothing", Open.class);
    LISTS.put("role", ByRole.class);
    LISTS.put("address", ByAddress.class);
    LISTS.put("record address", ByRecord.class);
    LISTS.put("address for a new one", ForNew.class);
    PARTS.put("inner", Inner.class);
    PARTS.put("selector", Choice.class);
    PARTS.put("usual", Usual.class);
    for (var part :
        List.of(
            Detail.class,
            Editor.class,
            Form.class,
            Row.class,
            Filters.class,
            Part.class,
            Deep.class,
            Line.class,
            Range.class,
            Shared.class,
            Kept.class,
            InnerRow.class,
            SelectorRow.class,
            Composed.class,
            Cities.class,
            Towns.class,
            Opened.class)) {
      PARTS.put(part.getSimpleName().toLowerCase(), part);
    }
  }

  private static HttpServer source;

  @BeforeAll
  static void start() throws IOException {
    source = HttpServer.create(new InetSocketAddress("127.0.0.1", PORT), 0);
    source.createContext(
        "/",
        exchange -> {
          var answer = "[{\"value\": \"SEVEN\", \"label\": \"SEVEN\"}]".getBytes();
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, answer.length);
          exchange.getResponseBody().write(answer);
          exchange.close();
        });
    source.start();
  }

  @AfterAll
  static void stop() {
    source.stop(0);
  }

  static Stream<String> closings() {
    return LISTS.keySet().stream();
  }

  @ParameterizedTest
  @MethodSource("closings")
  void whatAListDeclaresGoesWithIt(String closedBy, @TempDir Path specs) throws IOException {
    JsonNode says =
        new ObjectMapper()
            .readTree(new File("../../../conformance/who-sees-what/parts.json"))
            .get("closed by")
            .get(closedBy);
    SpecsDir.write(
        specs,
        Map.of(
            "routes.yaml",
            "type: Routes\nroutes:\n"
                + Stream.of("parts-kept", "parts-address", "parts-record/:id", "parts-new/new")
                    .map(at -> "  - {route: '" + at + "', access: {roles: [boss]}}\n")
                    .reduce("", String::concat)));
    SpecsDir.over(
        specs,
        cl -> {
          try (var mateu =
              TestMateu.withUis(
                  LISTS.get(closedBy), Anyone.class, KeptPage.class, PartsApp.class)) {
            var expected = new LinkedHashMap<String, String>();
            var given = new LinkedHashMap<String, String>();
            PARTS.forEach(
                (name, part) -> {
                  assertThat(ask(mateu, part, "boss")).as(name).isEqualTo(all(part));
                  expected.put(
                      name,
                      says.path(name).asText(says.get("rest").asText()).equals("the same")
                          ? all(part)
                          : "nothing");
                  given.put(name, ask(mateu, part, "staff"));
                });
            assertThat(given).as("without the role").isEqualTo(expected);
          }
          return null;
        });
  }

  @ParameterizedTest
  @MethodSource("closings")
  void whatAButtonOpensWithoutSayingItsClassNeedsARoleOfItsOwn(String closedBy, @TempDir Path specs)
      throws IOException {
    SpecsDir.write(
        specs,
        Map.of(
            "routes.yaml",
            "type: Routes\nroutes:\n"
                + Stream.of("parts-address", "parts-record/:id", "parts-new/new")
                    .map(at -> "  - {route: '" + at + "', access: {roles: [boss]}}\n")
                    .reduce("", String::concat)));
    SpecsDir.over(
        specs,
        cl -> {
          try (var mateu = TestMateu.withUis(LISTS.get(closedBy), Anyone.class)) {
            for (var role : List.of("boss", "staff")) {
              assertThat(ask(mateu, Untold.class, role)).isEqualTo(all(Untold.class));
              assertThat(finishes(mateu, UntoldSteps.class, role)).isTrue();
              var may = role.equals("boss");
              assertThat(ask(mateu, UntoldForTheBoss.class, role))
                  .isEqualTo(may ? all(UntoldForTheBoss.class) : "nothing");
              assertThat(finishes(mateu, UntoldStepsForTheBoss.class, role)).isEqualTo(may);
            }
          }
          return null;
        });
  }

  private static boolean finishes(TestMateu mateu, Class<?> wizard, String role) {
    DID.clear();
    run(mateu, wizard, "finish", Map.of(), role);
    return DID.contains("finish");
  }

  private static String all(Class<?> part) {
    return Listing.class.isAssignableFrom(part) ? "rows" : "options lookup button";
  }

  private static String ask(TestMateu mateu, Class<?> part, String role) {
    if (Listing.class.isAssignableFrom(part)) {
      return run(mateu, part, "search", Map.of(), role).contains("SEVEN") ? "rows" : "nothing";
    }
    var gave = new ArrayList<String>();
    var options = Map.<String, Object>of("_sourceKind", "options", "_sourceId", "country");
    if (run(mateu, part, "__restfetch__", options, role).contains("SEVEN")) {
      gave.add("options");
    }
    if (run(mateu, part, "search-town", Map.of(), role).contains("SEVEN")) {
      gave.add("lookup");
    }
    DID.clear();
    run(mateu, part, "ring", Map.of(), role);
    if (!DID.isEmpty()) {
      gave.add("button");
    }
    return gave.isEmpty() ? "nothing" : String.join(" ", gave);
  }

  private static String run(
      TestMateu mateu, Class<?> part, String action, Map<String, Object> says, String role) {
    try {
      return JsonSerializer.toJson(
          mateu.run(
              RunActionRqDto.builder()
                  .route("/parts-anyone")
                  .consumedRoute("_empty")
                  .serverSideType(part.getName())
                  .actionId(action)
                  .initiatorComponentId("x")
                  .componentState(Map.of("id", "7"))
                  .parameters(says)
                  .build(),
              TestIdentities.headersWithRoles(role)));
    } catch (MateuForbiddenException refused) {
      return "";
    }
  }
}
