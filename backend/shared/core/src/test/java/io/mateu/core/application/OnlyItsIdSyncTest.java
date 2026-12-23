package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;
import jakarta.persistence.CascadeType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.ManyToOne;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * An object that a client sends with nothing but its id is a reference to it, and is saved as such:
 * it is only what a form shows of another object that is never saved under it.
 */
class OnlyItsIdSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  public static class Customer {
    @GeneratedValue public Long id;
    public String name;

    @Override
    public String toString() {
      return id + "/" + name;
    }
  }

  public static class Restricted {
    @GeneratedValue public Long id;
    public String name;

    @EyesOnly(roles = "boss")
    public String credit = "none";

    @Override
    public String toString() {
      return id + "/" + name;
    }
  }

  /** Offers none. */
  public static class Nobody implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(
        String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
      return ListingData.of(new Option[0]);
    }
  }

  public static class Order implements Identifiable {
    public String id = "9";
    @ManyToOne public Customer relation;

    @ManyToOne(cascade = CascadeType.MERGE)
    public Customer cascaded;

    public Customer plain;

    @Lookup(search = Nobody.class)
    public Customer chosen;

    @ManyToOne public Restricted restricted;

    @ManyToOne(cascade = CascadeType.ALL)
    public Restricted owned;

    static Restricted hers() {
      var one = new Restricted();
      one.id = 1L;
      one.name = "Ana";
      one.credit = "HUSH";
      return one;
    }

    static Customer ana() {
      var one = new Customer();
      one.id = 1L;
      one.name = "Ana";
      return one;
    }

    static Order stored() {
      var order = new Order();
      order.id = "1";
      order.relation = ana();
      order.cascaded = ana();
      order.plain = ana();
      order.chosen = ana();
      order.restricted = hers();
      order.owned = hers();
      return order;
    }

    @Override
    public String id() {
      return id;
    }

    Object the(String field) {
      return switch (field) {
        case "relation" -> relation;
        case "cascaded" -> cascaded;
        case "plain" -> plain;
        case "restricted" -> restricted;
        case "owned" -> owned;
        default -> chosen;
      };
    }
  }

  static Order saved;

  @UI("/only-id")
  public static class Orders extends AutoCrud<Order> {
    @Override
    public CrudStore<Order> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Order> findById(String id) {
          return "1".equals(id) ? Optional.of(Order.stored()) : Optional.empty();
        }

        @Override
        public String save(Order entity) {
          saved = entity;
          return entity.id;
        }

        @Override
        public List<Order> findAll() {
          return List.of(Order.stored());
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  @BeforeEach
  void nothingSaved() {
    saved = null;
  }

  private static JsonNode ask(String route, String action, Object state) {
    return ask("staff", route, action, state);
  }

  private static JsonNode ask(String role, String route, String action, Object state) {
    try (var mateu = TestMateu.withUis(Orders.class)) {
      return JSON.valueToTree(
          mateu.run(
              RunActionRqDto.builder()
                  .route(route)
                  .consumedRoute("/only-id")
                  .serverSideType(Orders.class.getName())
                  .actionId(action)
                  .initiatorComponentId("x")
                  .componentState(Map.of())
                  .parameters(state == null ? Map.of() : Map.of("initiatorState", state))
                  .build(),
              TestIdentities.headersWithRoles(role)));
    }
  }

  private static ObjectNode form(String route) {
    for (var one : ask(route, "", null).findValues("initialData")) {
      if (one.has("relation") || route.endsWith("/new")) {
        return (ObjectNode) one.deepCopy();
      }
    }
    // the inputs of a new one, as a browser that sends them all
    var state = JSON.createObjectNode().put("id", "");
    for (var field : List.of("relation", "cascaded", "plain", "chosen")) {
      state.putNull(field).put(field + "-id", "").put(field + "-name", "");
    }
    return state;
  }

  @ParameterizedTest(name = "{0} {1} form={2}")
  @CsvSource({
    "relation,create,false", "relation,create,true", "relation,save,false", "relation,save,true",
    "cascaded,create,false", "cascaded,create,true", "cascaded,save,false", "cascaded,save,true",
    "plain,create,false", "plain,create,true", "plain,save,false", "plain,save,true",
    "chosen,create,false", "chosen,create,true", "chosen,save,false", "chosen,save,true",
  })
  void whoeverSendsItsIdRefersToIt(String field, String action, boolean fromTheForm) {
    var route = action.equals("create") ? "/only-id/new" : "/only-id/1/edit";
    var state = fromTheForm ? form(route) : JSON.createObjectNode();
    state.set(field, JSON.createObjectNode().put("id", 2));
    var answer = ask(route, action, JSON.convertValue(state, Map.class));
    System.out.println(
        "ONLYID "
            + field
            + " "
            + action
            + " form="
            + fromTheForm
            + " -> "
            + (saved == null ? answer.at("/messages/0/text").asText() : saved.the(field)));
    assertEquals("2/null", saved == null ? "" + answer : "" + saved.the(field));
  }

  /**
   * The rest of it would be made up: its user is told so, unless there is a list to read it from.
   */
  @ParameterizedTest
  @CsvSource({"restricted,create", "restricted,save", "owned,create", "owned,save"})
  void oneWithWhatTheyMayNotSeeIsNotSaved(String field, String action) {
    var state = JSON.createObjectNode();
    state.set(field, JSON.createObjectNode().put("id", 2));
    var route = action.equals("create") ? "/only-id/new" : "/only-id/1/edit";
    var answer = ask(route, action, JSON.convertValue(state, Map.class));
    assertNull(saved);
    assertTrue(answer.toString().contains("it has data that you can't see"), "" + answer);
  }

  /** The form's inputs still say what the one before was: only what was edited is the new one's. */
  @ParameterizedTest(name = "{0} {1} whole={2}")
  @CsvSource({
    "staff,relation,false", "staff,relation,true", "staff,cascaded,false", "staff,cascaded,true",
    "boss,relation,false", "boss,relation,true", "boss,cascaded,false", "boss,cascaded,true",
    "boss,owned,false", "boss,owned,true",
  })
  void whatTheInputsSayOfTheOneBeforeIsNoPartOfTheNewOne(String role, String field, boolean whole) {
    for (var edited : List.of(false, true)) {
      saved = null;
      var state = JSON.createObjectNode();
      var other = JSON.createObjectNode().put("id", 2);
      state.set(field, whole ? other.put("name", "Bo") : other);
      state.put(field + "-id", 1).put(field + "-name", edited ? "Zed" : "Ana");
      state.put(field + "-credit", "HUSH");
      ask(role, "/only-id/1/edit", "save", JSON.convertValue(state, Map.class));
      assertEquals(
          "2/" + (edited ? "Zed" : whole ? "Bo" : "null"),
          saved == null ? "" : "" + saved.the(field));
      if (field.equals("owned")) {
        assertTrue(!"HUSH".equals(saved.owned.credit), saved.owned.credit);
      }
      // the rest of the record is as it was
      assertEquals("1/Ana", "" + saved.plain);
    }
  }
}
