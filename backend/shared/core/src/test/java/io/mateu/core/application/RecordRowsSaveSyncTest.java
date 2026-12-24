package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Consumer;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * The rows of a record, both of them Java {@code record}s, in every way there is to save it: each
 * row keeps what the user may not see or change of it, removed, moved or added with the grid's own
 * buttons, and a new one has none.
 */
class RecordRowsSaveSyncTest {

  private static final ObjectMapper JSON =
      new ObjectMapper()
          .registerModule(new com.fasterxml.jackson.datatype.jsr310.JavaTimeModule())
          .disable(com.fasterxml.jackson.databind.SerializationFeature.FAIL_ON_EMPTY_BEANS);

  public record Line(
      String id,
      String open,
      @EyesOnly(roles = "boss") String own,
      @ReadOnlyUnless(roles = "boss") String fixed)
      implements Identifiable {
    static Line of(int i) {
      return new Line("" + i, "open" + i, "own" + i, "fixed" + i);
    }

    @Override
    public String toString() {
      return id + ":" + open + "/" + own + "/" + fixed;
    }
  }

  public record Doc(String id, String name, List<Line> lines) implements Identifiable {
    String said() {
      return lines == null
          ? "none"
          : lines.stream().map(Line::toString).collect(Collectors.joining(" "));
    }
  }

  static final Map<String, Doc> DOCS = new LinkedHashMap<>();

  @UI("/record-rows")
  public static class Docs extends AutoCrud<Doc> {
    @Override
    public boolean editInDrawer() {
      return true;
    }

    @Override
    public io.mateu.uidl.data.CrudDisplay display() {
      return io.mateu.uidl.data.CrudDisplay.defaults().toBuilder()
          .saveAndNext(io.mateu.uidl.data.Toggle.on)
          .build();
    }

    @Override
    public CrudStore<Doc> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Doc> findById(String id) {
          return Optional.ofNullable(DOCS.get(id));
        }

        @Override
        public String save(Doc doc) {
          DOCS.put(doc.name(), doc);
          return doc.id();
        }

        @Override
        public List<Doc> findAll() {
          return List.copyOf(DOCS.values());
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  @UI("/record-rows-inline")
  @io.mateu.uidl.annotations.InlineEditing
  public static class InlineDocs extends Docs {
    @Override
    public boolean editInDrawer() {
      return false;
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Docs.class, InlineDocs.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void seed() {
    DOCS.clear();
    DOCS.put("1", new Doc("1", "one", List.of(Line.of(1), Line.of(2))));
    DOCS.put("2", new Doc("2", "two", List.of(Line.of(3))));
  }

  private static JsonNode ask(
      String role,
      String route,
      String action,
      Map<String, Object> state,
      Map<String, Object> with) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route("/record-rows" + route)
                .consumedRoute("/record-rows")
                .serverSideType(Docs.class.getName())
                .actionId(action)
                .initiatorComponentId("c1_app")
                .componentState(new HashMap<>(state))
                .parameters(with)
                .build(),
            TestIdentities.headersWithRoles(role)));
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> state(JsonNode answer) {
    var out = new HashMap<String, Object>();
    for (var key : List.of("initialData", "state")) {
      for (var one : answer.findValues(key)) {
        if (one.isObject() && one.has("lines")) {
          out.putAll(JSON.convertValue(one, Map.class));
        }
      }
    }
    return out;
  }

  private static Map<String, Object> grid(
      String role, String action, Map<String, Object> state, Map<String, Object> row) {
    var sent = new HashMap<>(state);
    sent.put("lines_selected_items", List.of(((List<?>) state.get("lines")).get(0)));
    var out = new HashMap<>(state);
    out.putAll(
        state(
            ask(
                role,
                "/1/edit",
                "lines_" + action,
                sent,
                row == null ? Map.of() : Map.of("initiatorState", row))));
    out.remove("lines_selected_items");
    return out;
  }

  private static String saved(String role, String save, Consumer<Map<String, Object>> change) {
    var state = state(ask(role, "/1/edit", "", Map.of(), Map.of()));
    assertTrue(state.containsKey("lines"), "the form: " + state);
    change.accept(state);
    state.put("name", "saved");
    var answer = ask(role, "/1/edit", save, state, Map.of());
    assertTrue(DOCS.containsKey("saved"), save + ": " + answer);
    return DOCS.get("saved").said();
  }

  @ParameterizedTest
  @ValueSource(strings = {"save", "save-and-next"})
  void eachRowKeepsItsOwn(String save) {
    for (var role : List.of("staff", "boss")) {
      assertEquals("1:open1/own1/fixed1 2:open2/own2/fixed2", saved(role, save, s -> {}), role);
      seed();
      assertEquals(
          "2:open2/own2/fixed2",
          saved(role, save, s -> s.putAll(grid(role, "remove", s, null))),
          "removed, " + role);
      seed();
      assertEquals(
          "2:open2/own2/fixed2 1:open1/own1/fixed1",
          saved(role, save, s -> s.putAll(grid(role, "move-down", s, null))),
          "moved, " + role);
      seed();
      var added = Map.<String, Object>of("id", "9", "open", "new");
      assertEquals(
          "2:open2/own2/fixed2 9:new/null/null",
          saved(
              role,
              save,
              s -> {
                s.putAll(grid(role, "remove", s, null));
                s.putAll(grid(role, "create", s, added));
              }),
          "the first removed and one added, " + role);
      seed();
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"save", "save-and-next"})
  void whatIsInventedIsNotSaved(String save) {
    var one = Map.of("id", "1", "open", "x", "own", "forged", "fixed", "forged");
    var fresh = Map.of("id", "9", "open", "y", "own", "forged", "fixed", "forged");
    assertEquals(
        "9:y/null/null 1:x/own1/fixed1 1:x/null/null",
        saved("staff", save, s -> s.put("lines", List.of(fresh, one, one))));
    seed();
    assertEquals(
        "9:y/forged/forged 1:x/forged/forged",
        saved("boss", save, s -> s.put("lines", List.of(fresh, one))));
  }

  /** A line of the listing changed in place: its rows are not cells of it, and stay. */
  @Test
  void aLineChangedInTheListingKeepsItsRows() {
    var answer =
        JSON.valueToTree(
            mateu.run(
                RunActionRqDto.builder()
                    .route("/record-rows-inline")
                    .consumedRoute("/record-rows-inline")
                    .serverSideType(InlineDocs.class.getName())
                    .actionId("update-row")
                    .initiatorComponentId("c1")
                    .componentState(Map.of())
                    .parameters(
                        Map.of(
                            "_editedRow",
                            Map.of(
                                "id",
                                "1",
                                "name",
                                "saved",
                                "lines",
                                List.of(Map.of("id", "2", "open", "x", "own", "forged")))))
                    .build(),
                TestIdentities.headersWithRoles("staff")));
    assertTrue(DOCS.containsKey("saved"), "update-row: " + answer);
    assertEquals("1:open1/own1/fixed1 2:open2/own2/fixed2", DOCS.get("saved").said());
  }

  @Test
  void aNewRecordHasNoneOfWhatIsInvented() {
    for (var role : List.of("staff", "boss")) {
      var state = new HashMap<String, Object>(state(ask(role, "/new", "", Map.of(), Map.of())));
      state.put("name", "saved");
      state.put(
          "lines",
          new ArrayList<>(
              List.of(Map.of("id", "9", "open", "y", "own", "forged", "fixed", "forged"))));
      var answer = ask(role, "/new", "create", state, Map.of());
      assertTrue(DOCS.containsKey("saved"), "create: " + answer);
      assertEquals(
          role.equals("boss") ? "9:y/forged/forged" : "9:y/null/null",
          DOCS.get("saved").said(),
          role);
      seed();
    }
  }
}
