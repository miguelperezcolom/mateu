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
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * An object chosen from a list: the list says what its user may read, and another one in the place
 * of the one the record had has nothing of that one.
 */
class ChosenObjectsSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  public static class Customer {
    public String id;
    public String name;

    @EyesOnly(roles = "boss")
    public String credit = "none";

    @Hidden public String code = "none";

    static Customer of(int n) {
      var customer = new Customer();
      customer.id = "" + n;
      customer.name = "name" + n;
      customer.credit = "HUSH" + n;
      customer.code = "code" + n;
      return customer;
    }

    @Override
    public String toString() {
      return id + "/" + name + "/" + credit + "/" + code;
    }
  }

  /** Looks for them by their name, a page at a time. */
  public static class Customers implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(
        String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
      var all =
          IntStream.rangeClosed(1, 150)
              .mapToObj(Customer::of)
              .filter(one -> one.name.contains(searchText))
              .map(one -> new Option(one, one.name))
              .toList();
      var from = Math.min(all.size(), pageable.page() * pageable.size());
      var to = Math.min(all.size(), from + pageable.size());
      return new ListingData<>(
          new Page<>("", pageable.size(), pageable.page(), all.size(), all.subList(from, to)));
    }
  }

  /** With nothing that anybody may not see or edit. */
  public static class Open {
    public String id;
    public String city;

    @Override
    public String toString() {
      return id + "/" + city;
    }
  }

  public static class Opens implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(
        String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
      var one = new Open();
      one.id = "2";
      one.city = "city2";
      return ListingData.of(new Option(one, one.city));
    }
  }

  /** With nothing that says which one it is, but what it says. */
  public static class Tag {
    public String text;

    @Hidden public String code = "none";

    @Override
    public String toString() {
      return text + "/" + code;
    }
  }

  public static class Tags implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(
        String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
      return ListingData.of(
          java.util.stream.Stream.of("a", "b")
              .map(
                  text -> {
                    var one = new Tag();
                    one.text = text;
                    one.code = "code-" + text;
                    return new Option(one, text);
                  })
              .toArray(Option[]::new));
    }
  }

  /** Its id is not drawn, and the client has it. */
  public static class Undrawn {
    @Hidden public String id;
    public String name;

    @Override
    public String toString() {
      return id + "/" + name;
    }
  }

  public static class Order implements Identifiable {
    public String id = "9";

    @jakarta.persistence.ManyToOne(cascade = jakarta.persistence.CascadeType.MERGE)
    public Undrawn undrawn;

    @Lookup(search = Tags.class)
    public Tag tag;

    @Lookup(search = Customers.class)
    public Customer customer;

    @Lookup(search = Opens.class)
    public Open open;

    /** The store writes it with the record. */
    @Lookup(search = Customers.class)
    @jakarta.persistence.ManyToOne(cascade = jakarta.persistence.CascadeType.MERGE)
    public Customer linked;

    @Lookup(search = Customers.class)
    public List<Customer> others = new ArrayList<>();

    static Order stored() {
      var order = new Order();
      order.id = "1";
      order.customer = Customer.of(1);
      order.undrawn = new Undrawn();
      order.undrawn.id = "1";
      order.undrawn.name = "Ana";
      order.linked = Customer.of(1);
      order.others = new ArrayList<>(List.of(Customer.of(3), Customer.of(4)));
      return order;
    }

    @Override
    public String id() {
      return id;
    }
  }

  static Order saved;

  @UI("/chosen")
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

  private static JsonNode ask(
      String role,
      String route,
      String action,
      Map<String, Object> state,
      Map<String, Object> more) {
    try (var mateu = TestMateu.withUis(Orders.class)) {
      return JSON.valueToTree(
          mateu.run(
              RunActionRqDto.builder()
                  .route(route)
                  .consumedRoute("/chosen")
                  .serverSideType(Orders.class.getName())
                  .actionId(action)
                  .initiatorComponentId("x")
                  .componentState(Map.of())
                  .parameters(state == null ? more : Map.of("initiatorState", state))
                  .build(),
              TestIdentities.headersWithRoles(role)));
    }
  }

  private static ObjectNode form(String role, String route) {
    for (var one : ask(role, route, "", null, Map.of()).findValues("initialData")) {
      if (one.has("others")) {
        return (ObjectNode) one.deepCopy();
      }
    }
    throw new AssertionError("no form");
  }

  @SuppressWarnings("unchecked")
  private static JsonNode save(String role, String route, String action, ObjectNode state) {
    return ask(role, route, action, JSON.convertValue(state, Map.class), Map.of());
  }

  private static ObjectNode picked(String id, String name) {
    return JSON.createObjectNode().put("id", id).put("name", name);
  }

  @ParameterizedTest
  @CsvSource({"staff", "boss"})
  void theListSaysWhatItsUserMayRead(String role) {
    var answer =
        ask(role, "/chosen/1/edit", "search-customer", null, Map.of("searchText", "", "size", 5))
            .toString();
    assertTrue(answer.contains("name1"), answer);
    assertEquals(role.equals("boss"), answer.contains("HUSH"), answer);
  }

  @ParameterizedTest(name = "{0} {1} {2}")
  @CsvSource({
    // the same, another, and one its name does not find
    "staff,1,name1,1/name1/HUSH1/code1",
    "staff,2,name2,2/name2/HUSH2/code2",
    "staff,140,renamed,140/renamed/HUSH140/code140",
  })
  void theOneChosenHasNothingOfTheOneBefore(String role, String id, String name, String is) {
    var state = form(role, "/chosen/1/edit");
    state.set("customer", picked(id, name).put("credit", "F").put("code", "F"));
    ((ArrayNode) state.get("others")).add(picked("5", "name5").put("credit", "F"));
    var answer = save(role, "/chosen/1/edit", "save", state);
    assertEquals(is, saved == null ? "" + answer : saved.customer.toString());
    assertEquals(
        "[3/name3/HUSH3/code3, 4/name4/HUSH4/code4, 5/name5/HUSH5/code5]", "" + saved.others);
  }

  /** What the client does not say of it is as the list has it, whoever sends it. */
  @ParameterizedTest(name = "{0} {1} {2}")
  @CsvSource({
    "staff,save,only",
    "staff,save,beside",
    "staff,create,only",
    "boss,save,only",
    "boss,save,beside",
    "boss,create,only",
    "staff,save,plain",
    "boss,save,plain",
    "boss,create,plain",
    "staff,save,linked",
    "staff,create,linked",
    "boss,save,linked",
    "boss,create,linked",
    "staff,save,part",
    "staff,create,part",
    "boss,save,part",
    "boss,create,part",
  })
  void oneThatIsSentByItsIdIsTheOneOfTheList(String role, String action, String how) {
    var route = action.equals("create") ? "/chosen/new" : "/chosen/1/edit";
    var state = form(role, route);
    var field = how.equals("plain") ? "open" : how.equals("linked") ? "linked" : "customer";
    state.set(field, JSON.createObjectNode().put("id", "2"));
    if (how.equals("part")) {
      ((ObjectNode) state.get(field)).put("name", "said");
    }
    if (how.equals("beside")) {
      state.put("customer-id", "1").put("customer-name", "name1").put("customer-credit", "HUSH1");
    }
    state.withArray("others").add(JSON.createObjectNode().put("id", "5"));
    var answer = save(role, route, action, state);
    assertTrue(saved != null, "" + answer);
    assertEquals(
        switch (how) {
          case "plain" -> "2/city2";
          case "part" -> "2/said/HUSH2/code2";
          default -> "2/name2/HUSH2/code2";
        },
        ""
            + (switch (field) {
              case "open" -> saved.open;
              case "linked" -> saved.linked;
              default -> saved.customer;
            }));
    assertEquals("5/name5/HUSH5/code5", "" + saved.others.get(saved.others.size() - 1));
  }

  /** One that says nothing is none of the list's. */
  @ParameterizedTest
  @CsvSource({"b,b/code-b", "'',/none", ",null/none", "z,z/none"})
  void oneWithNoIdIsTheOneThatSaysTheSame(String text, String is) {
    var state = form("staff", "/chosen/new");
    state.set("tag", JSON.createObjectNode().put("text", text));
    save("staff", "/chosen/new", "create", state);
    assertEquals(is, "" + saved.tag);
    state.set("tag", JSON.createObjectNode());
    save("staff", "/chosen/new", "create", state);
    assertEquals("null/none", "" + saved.tag);
  }

  /** Typed, and not chosen, where nothing says that the store makes none: it is a new one. */
  @ParameterizedTest
  @CsvSource({"staff", "boss"})
  void aNameTypedForANewOneIsNoneOfTheList(String role) {
    var state = form(role, "/chosen/new");
    state.putNull("customer").put("customer-name", "Zoe").put("customer-id", "");
    var answer = save(role, "/chosen/new", "create", state);
    assertEquals("null/Zoe/none/none", saved == null ? "" + answer : "" + saved.customer);
  }

  /** The same one: what is not sent of it is as it was, and what is sent empty is emptied. */
  @ParameterizedTest(name = "{0} {1} {2}")
  @CsvSource({
    "staff,customer,none,1/name1/HUSH1/code1", "boss,customer,none,1/name1/HUSH1/code1",
    "staff,linked,none,1/name1/HUSH1/code1", "boss,linked,none,1/name1/HUSH1/code1",
    "staff,linked,null,1/null/HUSH1/code1", "boss,linked,null,1/null/HUSH1/code1",
    "staff,linked,blank,1//HUSH1/code1", "boss,linked,blank,1//HUSH1/code1",
    "staff,linked,credit,1/name1/HUSH1/code1", "boss,linked,credit,1/name1/null/code1",
  })
  void whatIsNotSentOfTheSameOneIsAsItWas(String role, String field, String sent, String is) {
    var one = JSON.createObjectNode().put("id", "1");
    switch (sent) {
      case "null" -> one.putNull("name");
      case "blank" -> one.put("name", "");
      case "credit" -> one.putNull("credit");
      default -> {}
    }
    var state = JSON.createObjectNode();
    state.set(field, one);
    var answer = save(role, "/chosen/1/edit", "save", state);
    assertTrue(saved != null, "" + answer);
    assertEquals(is, "" + (field.equals("linked") ? saved.linked : saved.customer));
  }

  @Test
  void anIdThatIsNotDrawnSaysWhichOneItIsToo() {
    var state = form("staff", "/chosen/1/edit");
    assertEquals("1", state.at("/undrawn/id").asText(), "" + state);
    state.put("undrawn-name", "Eve");
    save("staff", "/chosen/1/edit", "save", state);
    assertEquals("1/Eve", "" + saved.undrawn);
    state.remove("undrawn-name");
    state.set("undrawn", JSON.createObjectNode().put("name", "Bea"));
    save("staff", "/chosen/1/edit", "save", state);
    assertEquals("null/Bea", "" + saved.undrawn);
  }

  /** One that says nothing, beside the id of another written in its input. */
  @Test
  void theIdWrittenBesideAnEmptyOneIsLookedFor() {
    var state = form("boss", "/chosen/1/edit");
    state.set("customer", JSON.createObjectNode());
    state.put("customer-id", "999").put("customer-name", "Zoe");
    save("boss", "/chosen/1/edit", "save", state);
    assertNull(saved);
  }

  /** Nor in a list: it is a new one, with nothing of those there are. */
  @ParameterizedTest
  @CsvSource({"staff,save", "staff,create", "boss,save", "boss,create"})
  void aNewOneInAListIsNoneOfTheOthers(String role, String action) {
    var route = action.equals("create") ? "/chosen/new" : "/chosen/1/edit";
    for (var one :
        List.of(
            JSON.createObjectNode().put("name", "Zoe"),
            JSON.createObjectNode().put("name", "Zoe").putNull("id"))) {
      saved = null;
      var state = form(role, route);
      state.withArray("others").add(one);
      var answer = save(role, route, action, state);
      assertTrue(saved != null, "" + answer);
      assertEquals("null/Zoe/none/none", "" + saved.others.get(saved.others.size() - 1));
      if (action.equals("save")) {
        assertEquals("[3/name3/HUSH3/code3, 4/name4/HUSH4/code4]", "" + saved.others.subList(0, 2));
      }
    }
  }

  @Test
  void theFirstOneChosenIsWhole() {
    var state = form("staff", "/chosen/new");
    state.set("customer", picked("2", "name2"));
    var answer = save("staff", "/chosen/new", "create", state);
    assertEquals("2/name2/HUSH2/code2", saved == null ? "" + answer : saved.customer.toString());
  }

  @Test
  void oneThatIsNotOfferedIsNotSaved() {
    var state = form("staff", "/chosen/1/edit");
    state.set("customer", picked("999", "nobody"));
    var answer = save("staff", "/chosen/1/edit", "save", state);
    assertNull(saved);
    assertEquals("error", answer.at("/messages/0/variant").asText(), answer.toString());
    assertTrue(answer.toString().contains("Nothing was saved"), answer.toString());
  }

  @Test
  void whoMayWriteItAllWritesIt() {
    var state = form("boss", "/chosen/1/edit");
    state.set("customer", picked("2", "name2").put("credit", "changed"));
    save("boss", "/chosen/1/edit", "save", state);
    assertEquals("2/name2/changed/code2", saved.customer.toString());
  }

  /** By its id alone: what it says is what the list says of it. */
  @Test
  void theIdWrittenInItsInputIsLookedFor() {
    var state = form("staff", "/chosen/1/edit");
    state.put("customer-id", "2").put("customer-name", "name1");
    var answer = save("staff", "/chosen/1/edit", "save", state);
    assertEquals("2/name2/HUSH2/code2", saved == null ? "" + answer : saved.customer.toString());
    saved = null;
    state.put("customer-id", "999");
    save("staff", "/chosen/1/edit", "save", state);
    assertNull(saved);
  }
}
