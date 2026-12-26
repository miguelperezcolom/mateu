package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.PrimaryKey;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * The object inside an EXISTING row of a list (#1675), as a browser edits it: the row's form shows
 * the object's fields by the name of their inputs ({@code address-city}), its Save puts what was
 * typed in the object of that row, and the page's save stores it. In a crud and on an ordinary
 * page.
 */
@SuppressWarnings("unchecked")
class RowObjectSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper();

  public static class Geo {
    public String zone;
    @Hidden public String grid;
    public boolean exact = true;
  }

  public static class Address {
    public String street;
    public String city;
    public int floor;
    public Kind kind;
    public String note = "as made";
    @Hidden public String code;

    @EyesOnly(roles = "boss")
    public String secret = "none";

    public boolean main = true;
    public List<String> tags;
    public Geo geo;
  }

  public enum Kind {
    FLAT,
    HOUSE
  }

  public static class Owner {
    @PrimaryKey public String id;
    public String name;
  }

  public static class Line {
    public String concept;
    public Owner owner;
    public Address address;
  }

  public static class Order implements Identifiable {
    public String id;
    public String name;
    public List<Line> lines;

    @Override
    public String id() {
      return id;
    }
  }

  static final List<JsonNode> SAVED = new ArrayList<>();

  static Line line(String concept, String city) {
    var line = new Line();
    line.concept = concept;
    if (city != null) {
      line.address = new Address();
      line.address.street = "Street of " + city;
      line.address.city = city;
      line.address.floor = 3;
      line.address.kind = Kind.HOUSE;
      line.owner = new Owner();
      line.owner.id = "o-" + city;
      line.owner.name = "Owner of " + city;
      line.address.note = null;
      line.address.code = "code-" + city;
      line.address.secret = "secret-" + city;
      line.address.geo = new Geo();
      line.address.geo.zone = "zone-" + city;
      line.address.geo.grid = "grid-" + city;
    }
    return line;
  }

  static List<Line> lines() {
    return new ArrayList<>(List.of(line("a", "Palma"), line("b", "Inca"), line("c", null)));
  }

  static Order stored() {
    var order = new Order();
    order.id = "1";
    order.name = "one";
    order.lines = lines();
    return order;
  }

  @UI("/row-object-crud")
  public static class Orders extends AutoCrud<Order> {
    @Override
    public CrudStore<Order> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Order> findById(String id) {
          return Optional.of(stored());
        }

        @Override
        public String save(Order entity) {
          SAVED.add(JSON.valueToTree(entity.lines));
          return entity.id;
        }

        @Override
        public List<Order> findAll() {
          return List.of(stored());
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  @UI("/row-object-page")
  public static class Page {
    public String name = "one";
    public List<Line> lines = lines();

    @Button
    public Message save() {
      SAVED.add(JSON.valueToTree(lines));
      return new Message("Saved");
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Orders.class, Page.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void reset() {
    SAVED.clear();
  }

  /** What a browser has on screen: the page's state and, while a row is open, its editor's. */
  private static final class Browser {
    final boolean crud;
    final String role;
    Map<String, Object> state = new HashMap<>();
    Map<String, Object> editor = new HashMap<>();

    Browser(String where, String role) {
      this.crud = where.equals("crud");
      this.role = role;
      var form = ask("", Map.of());
      for (var key : List.of("initialData", "state")) {
        for (var one : form.findValues(key)) {
          if (one.isObject() && one.has("lines")) {
            state.putAll(JSON.convertValue(one, Map.class));
          }
        }
      }
      assertThat(state).containsKey("lines");
      number();
    }

    JsonNode ask(String action, Map<String, Object> parameters) {
      var root = crud ? "/row-object-crud" : "/row-object-page";
      return JSON.valueToTree(
          mateu.run(
              RunActionRqDto.builder()
                  .route(crud ? root + "/1/edit" : root)
                  .consumedRoute(root)
                  .serverSideType((crud ? Orders.class : Page.class).getName())
                  .actionId(action)
                  .initiatorComponentId("x")
                  .componentState(JSON.convertValue(JSON.valueToTree(state), Map.class))
                  .parameters(JSON.convertValue(JSON.valueToTree(parameters), Map.class))
                  .build(),
              TestIdentities.headersWithRoles(role),
              Map.of()));
    }

    /** Takes an answer as the web client does: a new component starts afresh, a state is merged. */
    JsonNode take(JsonNode answer) {
      for (var fragment : answer.get("fragments")) {
        var target = fragment.path("targetComponentId").asText();
        var mine = target.equals("lines-container") ? editor : state;
        var component = fragment.path("component");
        if (component.isObject()) {
          mine.clear();
          if (component.path("initialData").isObject()) {
            mine.putAll(JSON.convertValue(component.get("initialData"), Map.class));
          }
        }
        if (fragment.path("state").isObject()) {
          mine.putAll(JSON.convertValue(fragment.get("state"), Map.class));
        }
      }
      number();
      return answer;
    }

    /** The grid numbers the rows that came without their number, as it is drawn. */
    void number() {
      var rows = (List<Map<String, Object>>) state.get("lines");
      for (var i = 0; i < rows.size(); i++) {
        rows.get(i).putIfAbsent("_rowNumber", i);
      }
    }

    Browser open(int row) {
      take(ask("lines_select", (Map<String, Object>) ((List<?>) state.get("lines")).get(row)));
      return this;
    }

    Browser move(String to) {
      take(ask("lines_" + to, Map.of("initiatorState", editor)));
      return this;
    }

    Browser type(String input, Object value) {
      editor.put(input, value);
      return this;
    }

    Browser saveRow() {
      take(ask("lines_save", Map.of("initiatorState", editor)));
      return this;
    }

    JsonNode save() {
      SAVED.clear();
      var answer = ask("save", Map.of());
      assertThat(SAVED).as(answer.toString()).hasSize(1);
      return SAVED.get(0);
    }
  }

  private static JsonNode expected(java.util.function.Consumer<List<Line>> change) {
    var lines = lines();
    change.accept(lines);
    return JSON.valueToTree(lines);
  }

  @ParameterizedTest
  @ValueSource(strings = {"crud", "page"})
  void theFormOfARowShowsWhatItsObjectHas(String where) {
    var browser = new Browser(where, "boss").open(1);
    assertThat(browser.editor)
        .containsEntry("concept", "b")
        .containsEntry("address-street", "Street of Inca")
        .containsEntry("address-city", "Inca")
        .containsEntry("address-floor", 3)
        .containsEntry("address-geo-zone", "zone-Inca");
  }

  @ParameterizedTest
  @ValueSource(strings = {"crud", "page"})
  void aChangeInTheObjectIsSavedInItsRow(String where) {
    var browser =
        new Browser(where, "boss")
            .open(1)
            .type("address-city", "Soller")
            .type("address-geo-zone", "north")
            .saveRow();
    assertThat(browser.save())
        .isEqualTo(
            expected(
                lines -> {
                  lines.get(1).address.city = "Soller";
                  lines.get(1).address.geo.zone = "north";
                }));
    // and the form opened again shows it
    assertThat(browser.open(1).editor)
        .containsEntry("address-city", "Soller")
        .containsEntry("address-geo-zone", "north");
  }

  @ParameterizedTest
  @ValueSource(strings = {"crud", "page"})
  void twoRowsKeepEachItsOwn(String where) {
    var saved =
        new Browser(where, "boss")
            .open(0)
            .type("address-city", "Deia")
            .saveRow()
            .open(1)
            .type("address-city", "Soller")
            .saveRow()
            .open(0)
            .type("address-street", "Major")
            .saveRow()
            .save();
    assertThat(saved)
        .isEqualTo(
            expected(
                lines -> {
                  lines.get(0).address.city = "Deia";
                  lines.get(0).address.street = "Major";
                  lines.get(1).address.city = "Soller";
                }));
  }

  @ParameterizedTest
  @ValueSource(strings = {"crud", "page"})
  void anUntouchedObjectStaysAsItWas(String where) {
    var browser = new Browser(where, "boss");
    var rows = JSON.valueToTree(browser.state.get("lines"));
    browser.open(0).saveRow().open(1).type("concept", "other").saveRow().open(2).saveRow();
    var after = JSON.<JsonNode>valueToTree(browser.state.get("lines"));
    for (var i = 0; i < 3; i++) {
      assertThat(after.get(i).get("address")).isEqualTo(rows.get(i).get("address"));
    }
    assertThat(browser.save()).isEqualTo(expected(lines -> lines.get(1).concept = "other"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"crud"})
  void whatTheUserIsNotToldOfTheObjectSurvives(String where) {
    var browser = new Browser(where, "staff").open(0);
    assertThat(browser.editor.toString()).doesNotContain("secret");
    browser.type("address-city", "Deia").saveRow();
    assertThat(browser.save()).isEqualTo(expected(lines -> lines.get(0).address.city = "Deia"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"crud", "page"})
  void aFieldOfTheObjectCanBeEmptied(String where) {
    var saved = new Browser(where, "boss").open(0).type("address-city", null).saveRow().save();
    assertThat(saved).isEqualTo(expected(lines -> lines.get(0).address.city = null));
  }

  @ParameterizedTest
  @ValueSource(strings = {"crud", "page"})
  void aRowWithoutTheObjectHasNoneUntilOneIsTyped(String where) {
    var browser = new Browser(where, "boss").open(2);
    assertThat(browser.editor.get("address-city")).isNull();
    assertThat(browser.saveRow().save().get(2).get("address").isNull()).isTrue();
    // inputs a client left blank say no object either
    browser.open(2).type("address-city", "").type("address-street", "").saveRow();
    assertThat(browser.save().get(2).get("address").isNull()).isTrue();
    var saved = browser.open(2).type("address-city", "Deia").saveRow().save();
    assertThat(saved.get(2).get("address").get("city").asText()).isEqualTo("Deia");
    assertThat(saved.get(0)).isEqualTo(expected(lines -> {}).get(0));
    assertThat(saved.get(1)).isEqualTo(expected(lines -> {}).get(1));
  }

  @ParameterizedTest
  @ValueSource(strings = {"crud", "page"})
  void anEnumOfTheObjectIsKeptUntouchedAndSavedWhenChanged(String where) {
    var browser = new Browser(where, "boss").open(0).type("address-city", "Deia").saveRow();
    assertThat(browser.save()).isEqualTo(expected(lines -> lines.get(0).address.city = "Deia"));
    assertThat(browser.open(1).editor).containsEntry("address-kind", "HOUSE");
    assertThat(browser.type("address-kind", "FLAT").saveRow().save())
        .isEqualTo(
            expected(
                lines -> {
                  lines.get(0).address.city = "Deia";
                  lines.get(1).address.kind = Kind.FLAT;
                }));
  }

  @ParameterizedTest
  @ValueSource(strings = {"crud", "page"})
  void anotherIdAloneDoesNotMakeTheObjectAnotherOne(String where) {
    var browser = new Browser(where, "boss").open(0).type("owner-id", "o-Inca");
    var answer = browser.ask("lines_save", Map.of("initiatorState", browser.editor));
    assertThat(answer.get("messages").toString()).contains("can't be changed by its id alone");
    assertThat(browser.take(answer)).isNotNull();
    assertThat(browser.save()).isEqualTo(expected(lines -> {}));
    // what is not its id is edited as anything else
    browser.type("owner-id", "o-Palma").type("owner-name", "Eve").saveRow();
    assertThat(browser.save()).isEqualTo(expected(lines -> lines.get(0).owner.name = "Eve"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"crud", "page"})
  void untouchedInputsOfNoObjectMakeNone(String where) {
    assertThat(untouched(where).saveRow().save()).isEqualTo(expected(lines -> {}));
    // with something typed there is one, with what its form shows; and none inside it
    var address =
        untouched(where).type("address-city", "Deia").saveRow().save().get(2).get("address");
    assertThat(address.get("city").asText()).isEqualTo("Deia");
    assertThat(address.get("main").asBoolean()).isFalse();
    assertThat(address.get("geo").isNull()).isTrue();
    var checked = new Browser(where, "boss").open(2).type("address-main", true).saveRow().save();
    assertThat(checked.get(2).get("address").get("main").asBoolean()).isTrue();
    // one that is there can be unchecked
    assertThat(new Browser(where, "boss").open(0).type("address-main", false).saveRow().save())
        .isEqualTo(expected(lines -> lines.get(0).address.main = false));
  }

  private static Browser untouched(String where) {
    return new Browser(where, "boss")
        .open(2)
        .type("address-main", false)
        .type("address-city", "")
        .type("address-tags", List.of())
        .type("address-geo-exact", false);
  }

  @ParameterizedTest
  @ValueSource(strings = {"crud", "page"})
  void movingToAnotherRowShowsTheObjectOfThatOne(String where) {
    var browser = new Browser(where, "boss").open(0).move("next");
    assertThat(browser.editor).containsEntry("address-city", "Inca");
    browser.move("next");
    // the row before had one: nothing of it is left in the form of a row that has none
    assertThat(browser.editor.get("address-city")).isNull();
    assertThat(browser.editor.get("address-geo-zone")).isNull();
    assertThat(browser.saveRow().save()).isEqualTo(expected(lines -> {}));
    browser.open(2).move("prev").type("address-city", "Soller").saveRow();
    assertThat(browser.save()).isEqualTo(expected(lines -> lines.get(1).address.city = "Soller"));
  }
}
