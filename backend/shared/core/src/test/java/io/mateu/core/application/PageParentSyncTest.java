package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.data.RouteEntry;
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
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * The Java half of {@code conformance/lists-in-tabs/page-parent.json}: the address decides whose
 * list a page embeds, so a check on the address and a check on the page's field see the parent the
 * list answers for. Python, .NET and TypeScript walk the same cases.
 */
class PageParentSyncTest {

  static final ObjectMapper JSON = new ObjectMapper();
  static final Path SPEC = Path.of("../../../conformance/lists-in-tabs/page-parent.json");
  static final List<List<String>> STORE = new ArrayList<>();
  static final List<String> SEEN = new ArrayList<>();

  public static class Row implements Identifiable {
    public String id = "r1";

    @Override
    public String id() {
      return id;
    }
  }

  abstract static class Store<T extends Identifiable> implements CrudStore<T> {
    @Override
    public String save(T entity) {
      return "7";
    }

    @Override
    public void deleteAllById(List<String> selectedIds) {}
  }

  @UI("/parent/rows")
  public static class Rows extends AutoCrud<Row> {
    String parentId;
    String ownerId;

    @Override
    public CrudStore<Row> store() {
      return new Store<>() {
        @Override
        public Optional<Row> findById(String id) {
          return Optional.of(new Row());
        }

        @Override
        public List<Row> findAll() {
          STORE.add(java.util.Arrays.asList(parentId, ownerId));
          return List.of(new Row());
        }
      };
    }
  }

  public abstract static class ParentPage implements PostHydrationHandler {
    @ReadOnly public String parentId;
    @ReadOnly public String ownerId;

    @Subresource(context = {"parentId", "ownerId"})
    public Rows list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      SEEN.add(parentId);
    }
  }

  public static class Loads extends ParentPage {
    @Override
    public void onHydrated(HttpRequest httpRequest) {
      super.onHydrated(httpRequest);
      ownerId = "owner-of-" + parentId;
    }
  }

  public static class LoadsIfEmpty extends ParentPage {
    @Override
    public void onHydrated(HttpRequest httpRequest) {
      super.onHydrated(httpRequest);
      if (ownerId == null) {
        ownerId = "owner-of-" + parentId;
      }
    }
  }

  public static class Initial extends ParentPage {
    public Initial() {
      ownerId = "me";
    }
  }

  public static class Mine extends ParentPage {
    @Override
    public void onHydrated(HttpRequest httpRequest) {
      super.onHydrated(httpRequest);
      if (ownerId == null) {
        ownerId = signedIn();
      }
    }

    private static String signedIn() {
      return "ana";
    }
  }

  public static class Opened extends ParentPage {
    @Override
    public void onHydrated(HttpRequest httpRequest) {
      super.onHydrated(httpRequest);
      if (ownerId == null) {
        throw new IllegalStateException("no owner to load");
      }
    }
  }

  public static class Unset extends ParentPage {}

  public static class Typed implements PostHydrationHandler {
    public String parentId;
    public String ownerId;

    @Subresource(context = {"parentId", "ownerId"})
    public Rows list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      SEEN.add(parentId);
    }
  }

  public static class Moving {
    @ReadOnly public String parentId;
    @ReadOnly public String ownerId = "first";

    @Subresource(context = {"parentId", "ownerId"})
    public Rows list;

    @Button
    public Object next() {
      ownerId = "second";
      return this;
    }
  }

  public static class Record implements Identifiable {
    public String id = "7";
    public String parentId = "7";

    @Subresource(context = "parentId")
    public Rows list;

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/parent/records")
  public static class Records extends AutoCrud<Record> {
    @ViewToolbarButton
    public Object touch(Record record) {
      return record;
    }

    @Override
    public CrudStore<Record> store() {
      return new Store<>() {
        @Override
        public Optional<Record> findById(String id) {
          return Optional.of(new Record());
        }

        @Override
        public List<Record> findAll() {
          return List.of(new Record());
        }
      };
    }
  }

  static final Map<String, Class<?>> PAGES =
      Map.of(
          "loads", Loads.class,
          "loads-if-empty", LoadsIfEmpty.class,
          "initial", Initial.class,
          "unset", Unset.class,
          "mine", Mine.class,
          "opened", Opened.class,
          "typed", Typed.class,
          "moving", Moving.class);

  public static class Routes implements RouteEntrySupplier {
    @Override
    public List<RouteEntry> routes() {
      return PAGES.entrySet().stream()
          .map(p -> RouteEntry.of("parent/" + p.getKey() + "/:parentId", p.getValue().getName()))
          .toList();
    }
  }

  static TestMateu mateu;
  static JsonNode spec;

  @BeforeAll
  static void boot() throws IOException {
    spec = JSON.readTree(SPEC.toFile());
    mateu = TestMateu.withUisAndBeans(List.of(new Routes()), Rows.class, Records.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void clear() {
    STORE.clear();
    SEEN.clear();
  }

  static Stream<Arguments> cases() throws IOException {
    var out = new ArrayList<Arguments>();
    for (var c : JSON.readTree(SPEC.toFile()).path("cases")) {
      out.add(Arguments.of(c, false));
      out.add(Arguments.of(c, true));
    }
    return out.stream();
  }

  @ParameterizedTest(name = "{0} known={1}")
  @MethodSource("cases")
  void theListAnswersForTheParentTheAddressNames(JsonNode c, boolean known) {
    var route = "/parent/" + c.path("page").asText() + "/A";
    var type = known ? PAGES.get(c.path("page").asText()).getName() : null;
    var state = (ObjectNode) c.path("state").deepCopy();
    if (c.path("refused").asBoolean()) {
      assertThat(
              ListsInTabsJourneyTest.refused(
                  () -> send(route, known ? route : "_empty", type, "", state)))
          .isTrue();
      return;
    }
    var query = JSON.convertValue(c.path("query"), Map.class);
    var answer =
        send(route, known ? route : "_empty", type, "", state, query == null ? Map.of() : query);
    assertThat(SEEN).isNotEmpty().containsOnly(c.path("sees").asText());
    assertThat(asked(answer))
        .containsExactly(c.path("parent").asText(null), textOf(c.path("owner")));
  }

  private static String textOf(JsonNode node) {
    return node.isNull() ? null : node.asText();
  }

  @Test
  void whatTheServerSetLastsAndCannotBeChangedByHand() {
    var route = "/parent/moving/A";
    var type = Moving.class.getName();
    var second = spec.path("moves").path("second").asText();
    var state = stateOf(send(route, route, type, "", JSON.createObjectNode()));
    var moved = send(route, route, type, "next", state);
    assertThat(asked(moved)).containsExactly("A", second);
    state.setAll(stateOf(moved));
    assertThat(asked(send(route, route, type, "", state))).containsExactly("A", second);
    assertThat(asked(send(route, route, type, "", state.deepCopy().put("ownerId", "B"))))
        .containsExactly("A", second);
    // the page's own seal is no use at another address
    assertThat(asked(send("/parent/moving/C", "/parent/moving/C", type, "", state)).get(0))
        .isEqualTo("C");
  }

  @Test
  void aRecordsButtonDrawsTheListsOfTheStoredRecord() {
    var type = Records.class.getName();
    var page =
        send(
            "/parent/records/7",
            "/parent/records",
            type,
            "",
            JSON.createObjectNode().put("_componentRoute", "/parent/records"));
    var state = stateOf(page);
    assertThat(asked(page).get(0)).isEqualTo("7");
    var answer =
        send(
            "/parent/records/7",
            "/parent/records",
            type,
            "action-on-view-touch",
            state.put("parentId", "8"));
    assertThat(asked(answer).get(0)).isEqualTo("7");
  }

  private static ObjectNode stateOf(JsonNode answer) {
    var state = JSON.createObjectNode();
    for (var fragment : answer.path("fragments")) {
      if (fragment.path("component").path("initialData") instanceof ObjectNode initial) {
        state.setAll(initial);
      }
      if (fragment.path("state") instanceof ObjectNode sent) {
        state.setAll(sent);
      }
    }
    return state;
  }

  /** What the list's store is asked for when it searches with what the page gave it. */
  private static List<String> asked(JsonNode answer) {
    var island =
        ListsInTabsJourneyTest.Tab.all(answer, "serverSideType", Rows.class.getName()).stream()
            .filter(n -> n.path("initialData").has("_seal"))
            .findFirst()
            .orElseThrow(() -> new AssertionError("no list in " + answer));
    STORE.clear();
    send(
        island.path("route").asText(),
        "/parent/rows",
        Rows.class.getName(),
        "search",
        (ObjectNode) island.path("initialData"));
    return STORE.get(STORE.size() - 1);
  }

  private static JsonNode send(
      String route, String consumed, String type, String action, ObjectNode state) {
    return send(route, consumed, type, action, state, Map.of());
  }

  @SuppressWarnings("unchecked")
  private static JsonNode send(
      String route,
      String consumed,
      String type,
      String action,
      ObjectNode state,
      Map<?, ?> query) {
    return JSON.valueToTree(
        mateu.runWithQuery(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(consumed)
                .serverSideType(type)
                .actionId(action)
                .initiatorComponentId("t")
                .componentState(JSON.convertValue(state, Map.class))
                .parameters(Map.of())
                .build(),
            (Map<String, String>) query));
  }
}
