package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.Creatable;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Editable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * The Java half of {@code conformance/lists-in-tabs/journey.json}: New, open, Edit, Cancel, Back
 * and Save in a list embedded in a page's tab. Python, .NET and TypeScript walk the same steps.
 */
class ListsInTabsJourneyTest {

  static final ObjectMapper JSON = new ObjectMapper();
  static final Path SPEC = Path.of("../../../conformance/lists-in-tabs/journey.json");
  static final Path FORGED = Path.of("../../../conformance/lists-in-tabs/forged-scope.json");

  /** Every call the lists make to their store. */
  static final List<String> STORE = new ArrayList<>();

  public static class Guest implements Identifiable {
    public String id;
    public String name;

    public Guest() {}

    Guest(String id, String name) {
      this.id = id;
      this.name = name;
    }

    @Override
    public String id() {
      return id;
    }
  }

  /** The rows of every booking, by booking. */
  static final Map<String, Map<String, Guest>> BY_BOOKING = new LinkedHashMap<>();

  static final List<Map<String, String>> SAVED = new ArrayList<>();

  static List<Guest> rowsOf(String booking) {
    STORE.add("rows");
    return BY_BOOKING.entrySet().stream()
        .filter(e -> booking == null || booking.equals(e.getKey()))
        .flatMap(e -> e.getValue().values().stream())
        .toList();
  }

  static Guest guest(String id) {
    STORE.add("find");
    return BY_BOOKING.values().stream()
        .flatMap(rows -> rows.values().stream())
        .filter(g -> g.id.equals(id))
        .findFirst()
        .orElse(null);
  }

  static String keep(String booking, Guest guest) {
    STORE.add("save");
    if (guest.id == null || guest.id.isEmpty()) guest.id = "g" + (10 + SAVED.size());
    SAVED.add(Map.of("bookingId", String.valueOf(booking), "name", guest.name));
    BY_BOOKING
        .computeIfAbsent(String.valueOf(booking), b -> new LinkedHashMap<>())
        .put(guest.id, guest);
    return guest.id;
  }

  /** Whose rows: the booking its page fixes, or none when it has its own route. */
  public abstract static class OfBooking extends AutoCrud<Guest> {
    String bookingId;

    @Override
    public CrudStore<Guest> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Guest> findById(String id) {
          return Optional.ofNullable(guest(id));
        }

        @Override
        public String save(Guest guest) {
          return keep(bookingId, guest);
        }

        @Override
        public List<Guest> findAll() {
          return rowsOf(bookingId);
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {
          STORE.add("delete");
        }
      };
    }
  }

  @UI("/conformance/lists-in-tabs/guests")
  @Title("Guests")
  public static class Guests extends OfBooking {}

  @Title("Notes")
  public static class Notes extends OfBooking {}

  /** The same with a listing that declares what it can do. */
  @Title("Calls")
  public static class Calls
      implements Listing<Guest>,
          Navigable<Guest, String>,
          Editable<Guest, String>,
          Creatable<Guest, String> {
    String bookingId;

    @Override
    public ListingData<Guest> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(rowsOf(bookingId));
    }

    @Override
    public Guest view(String id, HttpRequest httpRequest) {
      return guest(id);
    }

    @Override
    public Guest edit(String id, HttpRequest httpRequest) {
      return guest(id);
    }

    @Override
    public String save(HttpRequest httpRequest) {
      return keep(bookingId, httpRequest.getComponentState(Guest.class));
    }

    @Override
    public Guest creationForm(HttpRequest httpRequest) {
      return new Guest();
    }

    @Override
    public String create(HttpRequest httpRequest) {
      return keep(bookingId, httpRequest.getComponentState(Guest.class));
    }
  }

  @Title("Booking")
  public static class BookingPage {
    @ReadOnly public String bookingId;

    @Subresource(tab = "guests", context = "bookingId")
    public Guests guests;

    @Subresource(tab = "notes", context = "bookingId")
    public Notes notes;

    @Subresource(tab = "calls", context = "bookingId")
    public Calls calls;
  }

  public static class Routes implements RouteEntrySupplier {
    @Override
    public List<RouteEntry> routes() {
      return List.of(
          RouteEntry.of(
              "conformance/lists-in-tabs/bookings/:bookingId", BookingPage.class.getName()));
    }
  }

  static final Map<String, Class<?>> TYPES =
      Map.of("guests", Guests.class, "notes", Notes.class, "calls", Calls.class);

  static TestMateu mateu;
  static JsonNode spec;
  static JsonNode forged;

  @BeforeAll
  static void boot() throws IOException {
    spec = JSON.readTree(SPEC.toFile());
    forged = JSON.readTree(FORGED.toFile());
    mateu = TestMateu.withUisAndBeans(List.of(new Routes()), Guests.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void rows() {
    SAVED.clear();
    STORE.clear();
    BY_BOOKING.clear();
    for (var row : spec.path("rows")) {
      BY_BOOKING
          .computeIfAbsent(row.path("bookingId").asText(), b -> new LinkedHashMap<>())
          .put(
              row.path("id").asText(),
              new Guest(row.path("id").asText(), row.path("name").asText()));
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"guests", "notes", "calls"})
  void theListMovesInsideItsTab(String list) {
    var tab = new Tab(TYPES.get(list));
    for (var step : spec.path("steps")) {
      var action = step.path("action").asText();
      var at = list + ": " + step;
      switch (action) {
        case "" -> tab.open(spec.path("page").asText());
        // the browser's Back off the entry the renderer wrote for the record: the page again
        case "browser-back" -> tab.open(spec.path("page").asText());
        case "back" -> tab.back();
        default -> {
          step.path("type").properties().forEach(e -> tab.state.set(e.getKey(), e.getValue()));
          tab.press(action, step.path("row").asText(null));
        }
      }
      assertThat(tab.commands)
          .as(at)
          .doesNotContainAnyElementsOf(JSON.convertValue(spec.path("neverSent"), List.class));
      if (step.has("shows")) assertThat(tab.shown()).as(at).isEqualTo(step.path("shows").asText());
      if (step.has("name")) {
        assertThat(tab.state.path("name").asText()).as(at).isEqualTo(step.path("name").asText());
      }
      if (step.has("rows")) {
        assertThat(tab.rows).as(at).isEqualTo(JSON.convertValue(step.path("rows"), List.class));
      }
      if (step.has("saved")) {
        assertThat(SAVED).as(at).isNotEmpty();
        assertThat(SAVED.get(SAVED.size() - 1))
            .as(at)
            .isEqualTo(JSON.convertValue(step.path("saved"), Map.class));
      }
    }
  }

  @Test
  void whatThePageFixesWinsOverAFormThatNamesIt() {
    var tab = new Tab(Guests.class);
    tab.open(spec.path("page").asText());
    tab.press("new", null);
    tab.state.put("name", "Eve").put("bookingId", "8");
    tab.press("create", null);
    assertThat(SAVED).containsExactly(Map.of("bookingId", "7", "name", "Eve"));
  }

  static java.util.stream.Stream<org.junit.jupiter.params.provider.Arguments> forgedCases()
      throws IOException {
    var all = JSON.readTree(FORGED.toFile());
    var out = new ArrayList<org.junit.jupiter.params.provider.Arguments>();
    for (var list : all.path("lists")) {
      for (var c : all.path("cases")) {
        out.add(
            org.junit.jupiter.params.provider.Arguments.of(list.asText(), c.path("name").asText()));
      }
    }
    return out.stream();
  }

  @ParameterizedTest(name = "{0}: {1}")
  @org.junit.jupiter.params.provider.MethodSource("forgedCases")
  void aForgedScopeIsRefusedOrIgnored(String list, String name) {
    JsonNode c = null;
    for (var x : forged.path("cases")) if (x.path("name").asText().equals(name)) c = x;
    var tab = new Tab(TYPES.get(list));
    tab.open(forged.path("page").asText());
    var other = new Tab("notes".equals(list) ? Guests.class : Notes.class);
    other.open(forged.path("page").asText());
    if (c.has("after")) tab.press(c.path("after").asText(), null);
    var seal = tab.seal();
    switch (c.path("seal").asText("")) {
      case "tampered" -> {
        int dot = seal.indexOf('.');
        seal =
            seal.substring(0, dot + 1)
                + (seal.charAt(dot + 1) == 'A' ? 'B' : 'A')
                + seal.substring(dot + 2);
      }
      case "another list" -> seal = other.seal();
      case "stripped" -> seal = null;
      default -> {}
    }
    tab.forge(seal);
    c.path("state").properties().forEach(e -> tab.state.set(e.getKey(), e.getValue().deepCopy()));
    STORE.clear();
    SAVED.clear();
    var action = c.path("action").asText();
    var row = c.path("row").asText(null);
    if (c.path("refused").asBoolean()) {
      assertThat(refused(() -> tab.press(action, row))).as(name).isTrue();
      assertThat(STORE).as("the store was called for a refused request").isEmpty();
      return;
    }
    tab.press(action, row);
    if (c.has("rows"))
      assertThat(tab.rows).isEqualTo(JSON.convertValue(c.path("rows"), List.class));
    if (c.has("saved")) {
      assertThat(SAVED).containsExactly(JSON.convertValue(c.path("saved"), Map.class));
    }
  }

  /**
   * Whether the request was refused as forbidden (thrown, or answered as the 403 it travels as).
   */
  static boolean refused(Runnable request) {
    try {
      request.run();
      return false;
    } catch (RuntimeException e) {
      for (Throwable t = e; t != null; t = t.getCause()) {
        if (t instanceof io.mateu.core.application.security.MateuForbiddenException) return true;
      }
      throw e;
    }
  }

  @Test
  void aListOnItsOwnPageTakesNoScopeFromTheRequest() {
    var tab = new Tab(Guests.class);
    var answer =
        tab.send(
            "/conformance/lists-in-tabs/guests",
            "/conformance/lists-in-tabs/guests",
            Guests.class.getName(),
            "search",
            null,
            JSON.createObjectNode().put("bookingId", "8"));
    var names = new ArrayList<String>();
    for (var fragment : answer.path("fragments")) {
      fragment
          .path("data")
          .path("crud")
          .path("page")
          .path("content")
          .forEach(r -> names.add(r.path("name").asText()));
    }
    assertThat(names).hasSize(3);
  }

  @Test
  void aListWithNoRouteIsReachedOnlyThroughItsPage() {
    var tab = new Tab(Notes.class);
    assertThat(
            refused(
                () ->
                    tab.send(
                        "/_subresource/BookingPage/notes",
                        "/_subresource/BookingPage/notes",
                        Notes.class.getName(),
                        "search",
                        null,
                        JSON.createObjectNode().put("bookingId", "8"))))
        .isTrue();
    assertThat(STORE).isEmpty();
  }

  /** What a browser does with a list in a tab: loads it, presses its buttons, follows its moves. */
  static final class Tab {
    final String type;
    String base;
    String query;

    /** What the page gives the list. */
    ObjectNode seed = JSON.createObjectNode();

    ObjectNode state = JSON.createObjectNode();
    JsonNode page;
    List<String> rows = List.of();
    List<String> commands = new ArrayList<>();

    Tab(Class<?> crud) {
      this.type = crud.getName();
    }

    /** The seal the page gave the list. */
    String seal() {
      return seed.path("_seal").asText(null);
    }

    /** The list's next requests carry {@code seal} (none when null), in the route and the state. */
    void forge(String seal) {
      query =
          query.replaceAll(
              "&_seal=[^&]*",
              seal == null
                  ? ""
                  : java.util.regex.Matcher.quoteReplacement(
                      "&_seal="
                          + java.net.URLEncoder.encode(
                              seal, java.nio.charset.StandardCharsets.UTF_8)));
      if (seal == null) state.remove("_seal");
      else state.put("_seal", seal);
    }

    void open(String host) {
      var island =
          all(send(host, "_empty", null, "", null, JSON.createObjectNode()), "type", "ServerSide")
              .stream()
              .filter(n -> type.equals(n.path("serverSideType").asText()))
              .findFirst()
              .orElseThrow();
      seed = island.path("initialData").deepCopy();
      var home = all(island, "variant", "MEDIATOR").get(0);
      base = home.path("homeConsumedRoute").asText();
      query = home.path("homeRoute").asText().substring(base.length());
      commands.clear();
      load("");
    }

    void press(String action, String row) {
      commands.clear();
      apply(send(base + query, base, type, action, row, state));
    }

    void back() {
      if ("edit".equals(shown())) press("cancel-edit", null);
      if ("view".equals(shown())) press("cancel-view", null);
    }

    /** Another page of the crud: nothing of the one before carries over. */
    private void load(String inner) {
      state = seed.deepCopy();
      apply(send(base + inner + query, base, type, "", null, state));
    }

    private void apply(JsonNode answer) {
      answer.path("commands").forEach(c -> commands.add(c.path("type").asText()));
      for (var fragment : answer.path("fragments")) {
        if (fragment.path("state") instanceof ObjectNode sent) state.setAll(sent);
        var content = fragment.path("data").path("crud").path("page").path("content");
        if (content.isArray()) {
          rows = new ArrayList<>();
          content.forEach(r -> rows.add(r.path("name").asText()));
        }
        if (fragment.path("component").isObject()) {
          page = fragment.path("component");
          if (!all(page, "variant", "MEDIATOR").isEmpty()) {
            // the crud's own shell: its list is its home
            load("/list");
          } else if ("list".equals(shown())) {
            apply(send(base + query, base, type, "search", null, state));
          }
        } else if (fragment.path("state").has("_route")) {
          load(fragment.path("state").path("_route").asText());
        }
      }
    }

    String shown() {
      Set<String> buttons = new HashSet<>();
      all(page, "type", "Button").forEach(b -> buttons.add(b.path("actionId").asText()));
      for (var kind : List.of("new", "edit", "view")) {
        if (buttons.contains("cancel-" + kind)) return kind;
      }
      return "list";
    }

    JsonNode send(
        String route, String consumed, String sst, String action, String row, ObjectNode sent) {
      return JSON.valueToTree(
          mateu.run(
              RunActionRqDto.builder()
                  .route(route)
                  .consumedRoute(consumed)
                  .serverSideType(sst)
                  .actionId(action)
                  .initiatorComponentId("tab")
                  .componentState(JSON.convertValue(sent, Map.class))
                  .parameters(row == null ? Map.of() : Map.of("id", row))
                  .build()));
    }

    /** Every object of the tree whose {@code key} is {@code value}. */
    static List<JsonNode> all(JsonNode tree, String key, String value) {
      var found = new ArrayList<JsonNode>();
      if (tree == null) return found;
      if (value.equals(tree.path(key).asText(null))) found.add(tree);
      tree.forEach(child -> found.addAll(all(child, key, value)));
      return found;
    }
  }
}
