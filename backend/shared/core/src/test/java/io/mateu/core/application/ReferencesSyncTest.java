package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToOne;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * To change the customer of an order is to say another one, by an id that no form lets anybody
 * edit: that one is saved, with nothing of the one before. With the same id its own fixed fields
 * stay as they are; with none there is no customer any more.
 */
class ReferencesSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  public static class Generated {
    @GeneratedValue public Long id;
    public String name;
    public String city;
    @ReadOnly public String code = "new";

    @Override
    public String toString() {
      return id + "/" + name + "/" + city + "/" + code;
    }
  }

  public static class HiddenId {
    @Hidden public String id;
    public String name;
    public String city;
    @ReadOnly public String code = "new";

    @Override
    public String toString() {
      return id + "/" + name + "/" + city + "/" + code;
    }
  }

  public static class ReadOnlyId {
    @ReadOnly public String id;
    public String name;
    public String city;
    @ReadOnly public String code = "new";

    @Override
    public String toString() {
      return id + "/" + name + "/" + city + "/" + code;
    }
  }

  public static class Passport {
    public String id = "P1";
    public String kind = "k";
    @Hidden public String mark = "class";
  }

  public static class Trip {
    public String where = "w";
    public Passport passport = new Passport();
  }

  public static class SecretPassport {
    public String id = "P1";

    @EyesOnly(roles = "boss")
    public String note = "n";
  }

  public static class WithAnId {
    public String id;
    public String name;
  }

  public static class Restricted {
    @GeneratedValue public Long id;
    public String name;

    @EyesOnly(roles = "boss")
    public String credit = "none";

    @Override
    public String toString() {
      return id + "/" + name + "/" + credit;
    }
  }

  public static class Order implements Identifiable {
    public String id = "9";
    @ManyToOne public Generated customer;
    @OneToOne public Generated deposit;
    public Generated plain;
    public HiddenId hidden;
    public WithAnId coded = new WithAnId();
    public Passport passport = new Passport();
    public Trip trip = new Trip();
    public SecretPassport secretPassport = new SecretPassport();
    public ReadOnlyId readOnly;
    @ManyToOne public Restricted restricted;
    @ManyToMany public List<Generated> tags = new ArrayList<>();

    static Generated generated() {
      var one = new Generated();
      one.id = 1L;
      one.name = "Ana";
      one.city = "Palma";
      one.code = "c1";
      return one;
    }

    static Order stored() {
      var order = new Order();
      order.id = "1";
      order.customer = generated();
      order.deposit = generated();
      order.plain = generated();
      order.hidden = new HiddenId();
      order.hidden.id = "1";
      order.hidden.name = "Ana";
      order.hidden.city = "Palma";
      order.hidden.code = "c1";
      order.readOnly = new ReadOnlyId();
      order.readOnly.id = "1";
      order.readOnly.name = "Ana";
      order.readOnly.city = "Palma";
      order.readOnly.code = "c1";
      order.passport.mark = "kept";
      order.trip.passport.mark = "kept";
      order.restricted = new Restricted();
      order.restricted.id = 1L;
      order.restricted.name = "Ana";
      order.restricted.credit = "HUSH";
      order.tags.add(generated());
      return order;
    }

    @Override
    public String id() {
      return id;
    }

    Object the(String field) {
      return switch (field) {
        case "customer" -> customer;
        case "deposit" -> deposit;
        case "plain" -> plain;
        case "hidden" -> hidden;
        default -> readOnly;
      };
    }
  }

  static Order saved;

  @UI("/references")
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
    try (var mateu = TestMateu.withUis(Orders.class)) {
      return JSON.valueToTree(
          mateu.run(
              RunActionRqDto.builder()
                  .route(route)
                  .consumedRoute("/references")
                  .serverSideType(Orders.class.getName())
                  .actionId(action)
                  .initiatorComponentId("x")
                  .componentState(Map.of())
                  .parameters(state == null ? Map.of() : Map.of("initiatorState", state))
                  .build(),
              TestIdentities.headersWithRoles("staff")));
    }
  }

  /** The form as the browser sends it: each object, and its inputs beside it. */
  private static ObjectNode form(String route) {
    for (var one : ask(route, "", null).findValues("initialData")) {
      if (one.has("tags")) {
        var state = (ObjectNode) one.deepCopy();
        one.fields()
            .forEachRemaining(
                field -> {
                  if (field.getValue().isObject()) {
                    field
                        .getValue()
                        .fields()
                        .forEachRemaining(
                            in -> state.set(field.getKey() + "-" + in.getKey(), in.getValue()));
                  }
                });
        return state;
      }
    }
    throw new AssertionError("no form");
  }

  private static JsonNode save(String route, String action, ObjectNode state) {
    return ask(route, action, JSON.convertValue(state, Map.class));
  }

  private static ObjectNode bo() {
    return JSON.createObjectNode()
        .put("id", 2)
        .put("name", "Bo")
        .put("city", "Inca")
        .put("code", "c2");
  }

  @ParameterizedTest
  @ValueSource(strings = {"customer", "deposit", "plain", "hidden", "readOnly"})
  void anotherIsSavedWithNothingOfTheOneBefore(String field) {
    var state = form("/references/1/edit");
    state.set(field, bo());
    var answer = save("/references/1/edit", "save", state);
    assertEquals("2/Bo/Inca/c2", saved == null ? "" + answer : "" + saved.the(field));
  }

  @ParameterizedTest
  @ValueSource(strings = {"customer", "deposit", "plain", "hidden", "readOnly"})
  void withNoneThereIsNoneAnyMore(String field) {
    var state = form("/references/1/edit");
    state.putNull(field);
    var answer = save("/references/1/edit", "save", state);
    assertTrue(saved != null, "" + answer);
    assertNull(saved.the(field));
  }

  @ParameterizedTest
  @ValueSource(strings = {"customer", "deposit", "plain", "hidden", "readOnly"})
  void theSameKeepsWhatNobodyEdits(String field) {
    var state = form("/references/1/edit");
    ((ObjectNode) state.get(field)).put("code", "F");
    state.put(field + "-code", "F").put(field + "-city", "Soller");
    save("/references/1/edit", "save", state);
    assertEquals("1/Ana/Soller/c1", "" + saved.the(field));
  }

  @ParameterizedTest
  @ValueSource(strings = {"customer", "deposit", "plain", "hidden", "readOnly"})
  void aNewRecordHasTheOneItSays(String field) {
    var state = form("/references/new");
    state.set(field, bo());
    state.set("tags", JSON.createArrayNode().add(bo()));
    var answer = save("/references/new", "create", state);
    assertEquals("2/Bo/Inca/c2", saved == null ? "" + answer : "" + saved.the(field));
    assertEquals("[2/Bo/Inca/c2]", "" + saved.tags);
  }

  @ParameterizedTest
  @ValueSource(strings = {"customer", "deposit", "plain", "hidden", "readOnly"})
  void oneThatIsNewHasNoIdAndNothingNobodyEdits(String field) {
    var state = form("/references/new");
    state.set(field, bo().put("code", "F").put("id", ""));
    save("/references/new", "create", state);
    assertTrue(("" + saved.the(field)).endsWith("/Bo/Inca/new"), "" + saved.the(field));
  }

  @Test
  void ofSeveralEachIsTheOneItSays() {
    var state = form("/references/1/edit");
    var tags = (ArrayNode) state.get("tags");
    ((ObjectNode) tags.get(0)).put("code", "F");
    tags.insert(0, bo());
    save("/references/1/edit", "save", state);
    assertEquals("[2/Bo/Inca/c2, 1/Ana/Palma/c1]", "" + saved.tags);
    // another in the place of the only one
    saved = null;
    state = form("/references/1/edit");
    state.set("tags", JSON.createArrayNode().add(bo().put("_rowNumber", 0)));
    save("/references/1/edit", "save", state);
    assertEquals("[2/Bo/Inca/c2]", "" + saved.tags);
  }

  @Test
  void oneWithSomethingItsUserMayNotSeeIsNeverAMix() {
    var state = form("/references/1/edit");
    state.set("restricted", JSON.createObjectNode().put("id", 2).put("name", "Bo"));
    var answer = save("/references/1/edit", "save", state);
    assertNull(saved);
    assertEquals("error", answer.at("/messages/0/variant").asText(), "" + answer);
    assertTrue(answer.toString().contains("it has data that you can't see"), "" + answer);
    state.putNull("restricted");
    save("/references/1/edit", "save", state);
    assertNull(saved.restricted);
  }

  /** What the inputs show is of the one before: it is never saved as another's. */
  @ParameterizedTest
  @ValueSource(strings = {"customer", "deposit", "plain"})
  void anotherIdWrittenInItsInputIsNotSaved(String field) {
    for (var more : List.of(Map.<String, String>of(), Map.of("-name", "Bo"))) {
      for (var whole : List.of(true, false)) {
        saved = null;
        var state = form("/references/1/edit");
        state.put(field + "-id", 2);
        more.forEach((name, value) -> state.put(field + name, value));
        if (!whole) {
          state.remove(field);
        }
        var answer = save("/references/1/edit", "save", state);
        assertNull(saved, "" + answer);
        assertTrue(answer.toString().contains("can't be changed by its id alone"), "" + answer);
      }
    }
  }

  /** Nothing says it is a record of its own: its id is one more field, and this one is no input. */
  @ParameterizedTest
  @ValueSource(strings = {"hidden", "readOnly"})
  void theIdOfAValueThatNobodyEditsStays(String field) {
    var state = form("/references/1/edit");
    state.put(field + "-id", 2).put(field + "-name", "Bo");
    save("/references/1/edit", "save", state);
    assertEquals("1/Bo/Palma/c1", "" + saved.the(field));
  }

  /** A value of the record, as the number of a passport: to change it is an edit. */
  @Test
  void theIdOfAValueIsOneMoreField() {
    for (var name : List.of("passport", "trip-passport")) {
      for (var kind : List.of("k", "new")) {
        var state = form("/references/1/edit");
        state.put(name + "-id", "P2").put(name + "-kind", kind);
        var answer = save("/references/1/edit", "save", state);
        var is = name.equals("passport") ? saved.passport : saved.trip.passport;
        assertEquals("P2/" + kind + "/kept", is.id + "/" + is.kind + "/" + is.mark, "" + answer);
        saved = null;
      }
    }
  }

  @Test
  void theIdOfAValueWithSomethingItsUserMayNotSeeIsNotSaved() {
    var state = form("/references/1/edit");
    state.put("secretPassport-id", "P2");
    var answer = save("/references/1/edit", "save", state);
    assertNull(saved);
    assertTrue(answer.toString().contains("it has data that you can't see"), "" + answer);
  }

  @Test
  void aRelationThatOnlySaysItsIdIsNotSavedWithNothingInIt() {
    var state = form("/references/new");
    state.put("customer-id", 2);
    save("/references/new", "create", state);
    assertNull(saved);
    state.put("customer-name", "Bo");
    save("/references/new", "create", state);
    assertEquals("Bo", saved.customer.name);
  }

  @Test
  void theOneThatIsSentWholeIsSavedWhateverItsInputsSay() {
    var state = form("/references/1/edit");
    state.set("customer", bo());
    state.put("customer-id", 2);
    save("/references/1/edit", "save", state);
    assertEquals("2/Bo/Inca/c2", "" + saved.customer);
  }

  /** The id of a part of the record is its user's to write, unless the database says it. */
  @Test
  void aNewRecordAsksForTheIdOfItsPartsThatNoDatabaseGenerates() {
    var inputs = ask("/references/new", "", null).findValuesAsText("fieldId");
    assertTrue(inputs.contains("coded-id") && inputs.contains("coded-name"), "" + inputs);
    assertTrue(!inputs.contains("id") && !inputs.contains("customer-id"), "" + inputs);
    assertTrue(
        ask("/references/1/edit", "", null).findValuesAsText("fieldId").contains("coded-id"));
    var state = form("/references/new");
    state.put("coded-id", "ES").put("coded-name", "Spain");
    save("/references/new", "create", state);
    assertEquals("ES", saved.coded.id);
  }
}
