package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;
import jakarta.persistence.CascadeType;
import jakarta.persistence.ManyToOne;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** Which object a request refers to, in every way it can say it. */
class WhichObjectSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  static final String[] NAMES = {"", "Ana", "Bea", "Cai"};
  static final String[] CITIES = {"", "Palma", "Soller", "Alcudia"};

  /** A new one of the database's says no id, or 0. */
  static String said(Long id) {
    return id == null || id == 0 ? "null" : "" + id;
  }

  static String said(String text) {
    return text == null || text.isEmpty() ? "null" : text;
  }

  public static class Open {
    public Long id;
    public String name;
    public String city;

    @Override
    public String toString() {
      return said(id) + "/" + said(name) + "/" + said(city);
    }
  }

  public static class Customer {
    public Long id;
    public String name;
    public String city;

    @EyesOnly(roles = "boss")
    public String credit = "none";

    @Hidden public String code = "none";

    @Override
    public String toString() {
      return said(id) + "/" + said(name) + "/" + said(city) + "/" + credit + "/" + code;
    }
  }

  public static class Read {
    public Long id;
    public String name;
    public String city;

    @ReadOnlyUnless(roles = "boss")
    public String credit = "none";

    @Hidden public String code = "none";

    @Override
    public String toString() {
      return said(id) + "/" + said(name) + "/" + said(city) + "/" + credit + "/" + code;
    }
  }

  static Open open(int n) {
    var one = new Open();
    one.id = (long) n;
    one.name = NAMES[n];
    one.city = CITIES[n];
    return one;
  }

  static Customer customer(int n) {
    var one = new Customer();
    one.id = (long) n;
    one.name = NAMES[n];
    one.city = CITIES[n];
    one.credit = "HUSH" + n;
    one.code = "code" + n;
    return one;
  }

  static Read read(int n) {
    var one = new Read();
    one.id = (long) n;
    one.name = NAMES[n];
    one.city = CITIES[n];
    one.credit = "HUSH" + n;
    one.code = "code" + n;
    return one;
  }

  public static class Opens implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(
        String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
      return ListingData.of(
          Stream.of(1, 2, 3)
              .map(WhichObjectSyncTest::open)
              .filter(one -> one.name.toLowerCase().contains(searchText.toLowerCase()))
              .map(one -> new Option(one, one.name))
              .toArray(Option[]::new));
    }
  }

  public static class Customers implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(
        String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
      return ListingData.of(
          Stream.of(1, 2, 3)
              .map(WhichObjectSyncTest::customer)
              .filter(one -> one.name.toLowerCase().contains(searchText.toLowerCase()))
              .map(one -> new Option(one, one.name))
              .toArray(Option[]::new));
    }
  }

  public static class Reads implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(
        String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
      return ListingData.of(
          Stream.of(1, 2, 3)
              .map(WhichObjectSyncTest::read)
              .filter(one -> one.name.toLowerCase().contains(searchText.toLowerCase()))
              .map(one -> new Option(one, one.name))
              .toArray(Option[]::new));
    }
  }

  public static class OpenOrder implements Identifiable {
    public String id = "9";
    @ManyToOne public Open relation;

    @ManyToOne(cascade = CascadeType.MERGE)
    public Open merged;

    @Lookup(search = Opens.class)
    @ManyToOne
    public Open chosen;

    @Lookup(search = Opens.class)
    @ManyToOne(cascade = CascadeType.MERGE)
    public Open chosenMerged;

    public Open part;

    @Override
    public String id() {
      return id;
    }

    static OpenOrder stored() {
      var order = new OpenOrder();
      order.id = "1";
      order.relation = open(1);
      order.merged = open(1);
      order.chosen = open(1);
      order.chosenMerged = open(1);
      order.part = open(1);
      return order;
    }

    Object the(String field) {
      return switch (field) {
        case "relation" -> relation;
        case "merged" -> merged;
        case "chosen" -> chosen;
        case "chosenMerged" -> chosenMerged;
        default -> part;
      };
    }
  }

  public static class Order implements Identifiable {
    public String id = "9";
    @ManyToOne public Customer relation;

    @ManyToOne(cascade = CascadeType.MERGE)
    public Customer merged;

    @Lookup(search = Customers.class)
    @ManyToOne
    public Customer chosen;

    @Lookup(search = Customers.class)
    @ManyToOne(cascade = CascadeType.MERGE)
    public Customer chosenMerged;

    public Customer part;

    @Override
    public String id() {
      return id;
    }

    static Order stored() {
      var order = new Order();
      order.id = "1";
      order.relation = customer(1);
      order.merged = customer(1);
      order.chosen = customer(1);
      order.chosenMerged = customer(1);
      order.part = customer(1);
      return order;
    }

    Object the(String field) {
      return switch (field) {
        case "relation" -> relation;
        case "merged" -> merged;
        case "chosen" -> chosen;
        case "chosenMerged" -> chosenMerged;
        default -> part;
      };
    }
  }

  public static class ReadOrder implements Identifiable {
    public String id = "9";
    @ManyToOne public Read relation;

    @ManyToOne(cascade = CascadeType.MERGE)
    public Read merged;

    @Lookup(search = Reads.class)
    @ManyToOne
    public Read chosen;

    @Lookup(search = Reads.class)
    @ManyToOne(cascade = CascadeType.MERGE)
    public Read chosenMerged;

    public Read part;

    @Override
    public String id() {
      return id;
    }

    static ReadOrder stored() {
      var order = new ReadOrder();
      order.id = "1";
      order.relation = read(1);
      order.merged = read(1);
      order.chosen = read(1);
      order.chosenMerged = read(1);
      order.part = read(1);
      return order;
    }

    Object the(String field) {
      return switch (field) {
        case "relation" -> relation;
        case "merged" -> merged;
        case "chosen" -> chosen;
        case "chosenMerged" -> chosenMerged;
        default -> part;
      };
    }
  }

  static Object saved;

  @UI("/which-open")
  public static class OpenOrders extends AutoCrud<OpenOrder> {
    @Override
    public CrudStore<OpenOrder> store() {
      return new CrudStore<>() {
        @Override
        public Optional<OpenOrder> findById(String id) {
          return "1".equals(id) ? Optional.of(OpenOrder.stored()) : Optional.empty();
        }

        @Override
        public String save(OpenOrder entity) {
          saved = entity;
          return entity.id;
        }

        @Override
        public List<OpenOrder> findAll() {
          return List.of(OpenOrder.stored());
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  @UI("/which")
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

  @UI("/which-read")
  public static class ReadOrders extends AutoCrud<ReadOrder> {
    @Override
    public CrudStore<ReadOrder> store() {
      return new CrudStore<>() {
        @Override
        public Optional<ReadOrder> findById(String id) {
          return "1".equals(id) ? Optional.of(ReadOrder.stored()) : Optional.empty();
        }

        @Override
        public String save(ReadOrder entity) {
          saved = entity;
          return entity.id;
        }

        @Override
        public List<ReadOrder> findAll() {
          return List.of(ReadOrder.stored());
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  @UI("/which-page")
  public static class Page extends Order {
    public Page() {
      var there = Order.stored();
      relation = there.relation;
      merged = there.merged;
      chosen = there.chosen;
      chosenMerged = there.chosenMerged;
      part = there.part;
    }

    @Button
    public void take() {
      saved = this;
    }
  }

  @UI("/which-empty-page")
  public static class EmptyPage extends Order {
    @Button
    public void take() {
      saved = this;
    }
  }

  @UI("/which-page-read")
  public static class ReadPage extends ReadOrder {
    public ReadPage() {
      var there = ReadOrder.stored();
      relation = there.relation;
      merged = there.merged;
      chosen = there.chosen;
      chosenMerged = there.chosenMerged;
      part = there.part;
    }

    @Button
    public void take() {
      saved = this;
    }
  }

  @UI("/which-empty-page-read")
  public static class EmptyReadPage extends ReadOrder {
    @Button
    public void take() {
      saved = this;
    }
  }

  @UI("/which-page-open")
  public static class OpenPage extends OpenOrder {
    public OpenPage() {
      var there = OpenOrder.stored();
      relation = there.relation;
      merged = there.merged;
      chosen = there.chosen;
      chosenMerged = there.chosenMerged;
      part = there.part;
    }

    @Button
    public void take() {
      saved = this;
    }
  }

  @UI("/which-empty-page-open")
  public static class EmptyOpenPage extends OpenOrder {
    @Button
    public void take() {
      saved = this;
    }
  }

  static final List<String> FIELDS =
      List.of("relation", "merged", "chosen", "chosenMerged", "part");

  /**
   * staff: some of it is not theirs to see; boss: all of it is; open: nothing in it is anyone's.
   */
  static final List<String> USERS = List.of("staff", "boss", "open");

  static final List<String> IDS =
      List.of(
          "absent",
          "null",
          "blank",
          "zero",
          "same",
          "written",
          "offered",
          "text",
          "unlisted",
          "unknown");

  /** A form can post the first six; the others, only a client of its own. */
  static final List<String> WAYS =
      List.of(
          "form",
          "idInput",
          "emptied",
          "picked",
          "typedPicked",
          "nullTyped",
          "alone",
          "whole",
          "names",
          "aloneBeside",
          "blankBeside");

  private static JsonNode ask(
      TestMateu mateu, String user, String route, String action, Object state) {
    var ui =
        user.equals("open")
            ? OpenOrders.class
            : user.equals("reader") ? ReadOrders.class : Orders.class;
    var base =
        user.equals("open") ? "/which-open" : user.equals("reader") ? "/which-read" : "/which";
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(base + route)
                .consumedRoute(base)
                .serverSideType(ui.getName())
                .actionId(action)
                .initiatorComponentId("x")
                .componentState(Map.of())
                .parameters(state == null ? Map.of() : Map.of("initiatorState", state))
                .build(),
            TestIdentities.headersWithRoles(user.equals("boss") ? "boss" : "staff")));
  }

  /** The same, posted to a page that has them: its button is pressed. */
  private static JsonNode press(TestMateu mateu, String user, boolean empty, Object state) {
    Class<?> page =
        user.equals("open")
            ? empty ? EmptyOpenPage.class : OpenPage.class
            : user.equals("reader")
                ? empty ? EmptyReadPage.class : ReadPage.class
                : empty ? EmptyPage.class : Page.class;
    var route = page.getAnnotation(UI.class).value();
    @SuppressWarnings("unchecked")
    var said = (Map<String, Object>) state;
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(route)
                .serverSideType(page.getName())
                .actionId("take")
                .initiatorComponentId("x")
                .componentState(said)
                .parameters(Map.of())
                .build(),
            TestIdentities.headersWithRoles(user.equals("boss") ? "boss" : "staff")));
  }

  private static ObjectNode form(TestMateu mateu, String user, String route) {
    for (var one : ask(mateu, user, route, "", null).findValues("initialData")) {
      if (one.has("relation") || one.has("relation-name")) {
        return (ObjectNode) one.deepCopy();
      }
    }
    return JSON.createObjectNode();
  }

  private static void id(ObjectNode node, String key, String id) {
    switch (id) {
      case "null" -> node.putNull(key);
      case "blank" -> node.put(key, "");

      case "zero" -> node.put(key, 0);
      case "same" -> node.put(key, 1);
      case "offered" -> node.put(key, 2);
      case "written" -> node.put(key, "01");
      case "text" -> node.put(key, "2");
      case "unlisted" -> node.put(key, 4); // there is one, and nobody offers it
      case "unknown" -> node.put(key, 999);
      default -> {}
    }
  }

  /** What is posted: over what the form had, as a browser does, or by hand. */
  private static ObjectNode posted(
      ObjectNode form, String field, String id, String way, boolean creating, boolean forged) {
    var state = form.deepCopy();
    var had = state.get(field);
    List.copyOf(iterable(state)).stream()
        .filter(key -> key.equals(field) || key.startsWith(field + "-"))
        .forEach(state::remove);
    var object = JSON.createObjectNode();
    id(object, "id", id);
    var named = List.of("whole", "picked", "typedPicked").contains(way);
    if (named) {
      var n = id.equals("offered") || id.equals("text") ? 2 : 0;
      object.put("name", way.endsWith("icked") && n > 0 ? NAMES[n] : "Zoe");
      object.put("city", way.endsWith("icked") && n > 0 ? CITIES[n] : "Inca");
    }
    switch (way) {
      case "form", "idInput", "emptied" -> {
        // the object as it came, and what is written in its inputs
        state.set(field, had == null || creating ? JSON.nullNode() : had);
        id(state, field + "-id", id);
        var typed = way.equals("form");
        var empty = creating || way.equals("emptied");
        state.put(field + "-name", typed ? "Zoe" : empty ? "" : "Ana");
        state.put(field + "-city", typed ? "Inca" : empty ? "" : "Palma");
      }
      case "nullTyped" -> {
        // taken away, and then typed in what was left
        state.putNull(field);
        id(state, field + "-id", id);
        state.put(field + "-name", "Zoe").put(field + "-city", creating ? "" : "Palma");
      }
      case "names" -> {
        id(state, field + "-id", id);
        state.put(field + "-name", "Zoe").put(field + "-city", "Inca");
      }
      default -> {
        state.set(field, object);
        if (way.endsWith("icked") || way.equals("aloneBeside")) {
          // the inputs still say the one before
          if (creating) {
            state.putNull(field + "-id").put(field + "-name", "").put(field + "-city", "");
          } else {
            state.put(field + "-id", 1).put(field + "-name", "Ana").put(field + "-city", "Palma");
          }
        }
        if (way.equals("typedPicked")) {
          state.put(field + "-name", "Typed").put(field + "-city", creating ? "" : "Palma");
        }
        if (way.equals("blankBeside")) {
          state.putNull(field + "-id");
        }
      }
    }
    if (forged) {
      if (List.of("form", "names", "nullTyped").contains(way)) {
        state.put(field + "-credit", "F");
      }
      if (state.get(field) instanceof ObjectNode sent) {
        sent.put("credit", "F");
      }
    }
    return state;
  }

  private static List<String> iterable(ObjectNode node) {
    var out = new ArrayList<String>();
    node.fieldNames().forEachRemaining(out::add);
    return out;
  }

  private static String outcome(String user, String field, JsonNode answer) {
    if (saved == null) {
      var text = answer.at("/messages/0/text").asText();
      return "refused: " + (text.isEmpty() ? "?" : text);
    }
    var order = saved;
    var others = new StringBuilder();
    for (var other : FIELDS) {
      if (!other.equals(field)) {
        others.append(the(order, other)).append(' ');
      }
    }
    return "saved "
        + the(order, field)
        + " | others "
        + (others.toString().contains("Zoe")
            ? "?"
            : others.toString().replace("null", "").isBlank()
                ? "none"
                : others.toString().split("Ana").length == 5 ? "kept" : others);
  }

  private static Object the(Object order, String field) {
    return order instanceof Order one
        ? one.the(field)
        : order instanceof ReadOrder read ? read.the(field) : ((OpenOrder) order).the(field);
  }

  private static String one(String user, String id, String name, String city, int of) {
    var secret = of == 0 ? "/none/none" : "/HUSH" + of + "/code" + of;
    return "saved " + id + "/" + name + "/" + city + (user.equals("open") ? "" : secret);
  }

  static final String NOT_FOUND = "refused: could not be found";
  static final String NOT_BY_ID = "refused: by its id alone";
  static final String OVER = "refused: written over";
  static final String NO_ID = "refused: without its id";
  static final String UNSEEN = "refused: data that you can't see";

  /**
   * What each one must do. A reference (all but {@code part}) is the one its id says. With none it
   * is a new one: never one of the list, nor the one there was with another name. What is not known
   * of it is read from the list; else its user is told, when some of it is not theirs to see.
   */
  private static String expected(String action, String user, String field, String way, String id) {
    var part = field.equals("part");
    var lookup = field.startsWith("chosen");
    var merged = field.toLowerCase().endsWith("merged");
    var staff = user.equals("staff") || user.equals("reader");
    var number =
        switch (id) {
          case "same", "written" -> "1";
          case "offered", "text" -> "2";
          case "unlisted" -> "4";
          case "unknown" -> "999";
          default -> "null";
        };
    var none = number.equals("null");
    // another one that was chosen is as it was sent; one that is new, or the same, says what is
    // typed
    var typedCounts = part || none || !action.equals("create") && number.equals("1");
    var n = none || id.startsWith("un") ? 0 : Integer.parseInt(number);
    if (action.equals("create")) {
      switch (way) {
        case "form", "names", "idInput", "emptied", "nullTyped" -> {
          var alone = List.of("idInput", "emptied").contains(way);
          var name = alone ? "null" : "Zoe";
          var city = List.of("form", "names").contains(way) ? "Inca" : "null";
          if (none && alone) {
            return "saved null";
          }
          if (part) {
            return one(user, number, name, city, 0);
          }
          if (none) {
            return merged ? one(user, "null", name, city, 0) : NOT_FOUND;
          }
          if (lookup && n > 0) {
            return one(user, number, NAMES[n], CITIES[n], n);
          }
          if (lookup) {
            return NOT_FOUND;
          }
          return merged ? OVER : NOT_BY_ID;
        }
        default -> {
          var said = says(way, typedCounts, n, null, null);
          if (none || part) {
            return one(user, number, said[0], said[1], 0);
          }
          if (lookup && n > 0) {
            said = says(way, typedCounts, n, NAMES[n], CITIES[n]);
            return one(user, number, said[0], said[1], n);
          }
          return staff ? lookup ? NOT_FOUND : UNSEEN : one(user, number, said[0], said[1], 0);
        }
      }
    }
    switch (way) {
      case "form", "names", "idInput", "emptied" -> {
        var typed = List.of("form", "names").contains(way);
        var name = typed ? "Zoe" : way.equals("emptied") ? "null" : "Ana";
        var city = typed ? "Inca" : way.equals("emptied") ? "null" : "Palma";
        if (none && !part && !id.equals("absent") && !way.equals("idInput")) {
          return NO_ID;
        }
        if (id.equals("absent") || number.equals("1") || none) {
          return one(user, "1", name, city, 1);
        }
        if (part) {
          return staff ? UNSEEN : one(user, number, name, city, 1);
        }
        return !lookup ? NOT_BY_ID : n > 0 ? one(user, number, NAMES[n], CITIES[n], n) : NOT_FOUND;
      }
      case "nullTyped" -> {
        // the one there was is gone, whatever its inputs still say
        var typed = none || n == 1;
        if (part) {
          return "saved null";
        }
        if (typed) {
          return "saved null";
        }
        return !lookup ? NOT_BY_ID : n > 0 ? one(user, number, NAMES[n], CITIES[n], n) : NOT_FOUND;
      }
      default -> {
        if (part) {
          if (!none && n != 1) {
            var said = says(way, typedCounts, n, null, null);
            return staff ? UNSEEN : one(user, number, said[0], said[1], 0);
          }
          var beside = way.equals("aloneBeside");
          var said = says(way, typedCounts, n, beside ? "Ana" : null, beside ? "Palma" : null);
          var is =
              none && !user.equals("open")
                      || id.equals("absent") && (beside || way.endsWith("icked"))
                  ? "1"
                  : number;
          return one(user, is, said[0], said[1], 1).replace("HUSH1", staff ? "HUSH1" : "none");
        }
        if (n == 1) {
          var said = says(way, typedCounts, n, "Ana", "Palma");
          return one(user, "1", said[0], said[1], 1);
        }
        if (lookup && n > 0) {
          var said = says(way, typedCounts, n, NAMES[n], CITIES[n]);
          return one(user, number, said[0], said[1], n);
        }
        var said = says(way, typedCounts, n, null, null);
        return staff ? lookup ? NOT_FOUND : UNSEEN : one(user, number, said[0], said[1], 0);
      }
    }
  }

  /** The name and the city the object posted says, or what they are when it says none. */
  private static String[] says(String way, boolean typed, int n, String name, String city) {
    return switch (way) {
      case "picked" -> n == 2 ? new String[] {"Bea", "Soller"} : new String[] {"Zoe", "Inca"};
      case "typedPicked" ->
          new String[] {typed ? "Typed" : n == 2 ? "Bea" : "Zoe", n == 2 ? "Soller" : "Inca"};
      case "whole" -> new String[] {"Zoe", "Inca"};
      default -> new String[] {"" + name, "" + city};
    };
  }

  private static boolean isAsExpected(String is, String expected) {
    return expected.startsWith("refused: ")
        ? is.startsWith("refused: ") && is.contains(expected.substring(9))
        : is.equals(expected);
  }

  /** What the page loaded is that one: whole when its list has it, else as it came. */
  private static String loaded(String user, String field, String how) {
    var offered = how.endsWith("3") && field.startsWith("chosen");
    var typed = how.startsWith("loadedTyped");
    var name = !typed ? (how.endsWith("3") ? "Cai" : "Dan") : "Zoe";
    return "saved "
        + how.substring(how.length() - 1)
        + "/"
        + name
        + (how.endsWith("3") ? "/Alcudia" : "/Deia")
        + (user.equals("open")
            ? ""
            : offered ? "/HUSH3/code3" : "/none/code" + how.substring(how.length() - 1));
  }

  /**
   * In a page it is the one a save would take. What the page has may be another by now, so where a
   * save is refused it goes as it came: with nothing that is not the user's, nor of another one.
   */
  private static boolean isAsInAPage(
      String is, String expected, String user, String field, String how, boolean empty) {
    var restricted = List.of("staff", "reader").contains(user);
    if (!is.startsWith("saved") || (restricted && is.contains("/F"))) {
      return false;
    }
    if (restricted && how.startsWith("loaded")) {
      return is.startsWith(expected + " | ");
    }
    if (!restricted) {
      return true;
    }
    var secret = java.util.regex.Pattern.compile("saved ([^/]+)/.*/HUSH(.)").matcher(is);
    if (secret.find() && !secret.group(1).equals(secret.group(2))) {
      return false;
    }
    return field.equals("part")
        // with no object, and its inputs before it, nothing of it was ever read
        || (how.startsWith("nullTyped") && is.startsWith("saved null |"))
        || (expected.startsWith("refused")
            ? !is.contains("HUSH")
            : (empty && is.startsWith("saved null |"))
                || (empty && !field.startsWith("chosen"))
                || is.startsWith(expected + " | "));
  }

  @ParameterizedTest(name = "{0} {1}")
  @CsvSource({
    "save,staff",
    "save,boss",
    "save,open",
    "create,staff",
    "create,boss",
    "create,open",
    "save,reader",
    "create,reader",
    "page,staff",
    "page,reader",
    "page,boss",
    "page,open",
    "empty,staff",
    "empty,reader",
    "empty,boss",
    "empty,open",
  })
  void eachIsTheOneTheRequestSays(String action, String user) throws Exception {
    var creating = List.of("create", "empty").contains(action);
    var paged = List.of("page", "empty").contains(action);
    var route = creating ? "/new" : "/1/edit";
    var out = new ArrayList<String>();
    var wrong = new ArrayList<String>();
    try (var mateu =
        TestMateu.withUis(
            Orders.class,
            OpenOrders.class,
            ReadOrders.class,
            Page.class,
            ReadPage.class,
            OpenPage.class,
            EmptyPage.class,
            EmptyReadPage.class,
            EmptyOpenPage.class)) {
      var form = form(mateu, user, route);
      for (var field : FIELDS) {
        var asks = new java.util.LinkedHashMap<String, ObjectNode>();
        for (var way : WAYS) {
          for (var id : IDS) {
            asks.put(
                way + "," + id,
                posted(form, field, id, way, creating, List.of("staff", "reader").contains(user)));
          }
        }
        if (paged) {
          // the page's own code put another there, and the form is of that one
          for (var typed : List.of(false, true)) {
            for (var n : List.of(3, 4)) {
              var loaded = form.deepCopy();
              var name = n == 3 ? NAMES[3] : "Dan";
              var city = n == 3 ? CITIES[3] : "Deia";
              loaded.set(
                  field, JSON.createObjectNode().put("id", n).put("name", name).put("city", city));
              loaded.put(field + "-id", n).put(field + "-name", typed ? "Zoe" : name);
              loaded.put(field + "-city", city);
              loaded.put(field + "-code", "code" + n);
              asks.put((typed ? "loadedTyped," : "loaded,") + n, loaded);
            }
          }
        }
        asks.put("untouched,-", form.deepCopy());
        asks.put("removed,-", form.deepCopy().putNull(field));
        asks.forEach(
            (how, state) -> {
              saved = null;
              String is;
              try {
                is =
                    outcome(
                        user,
                        field,
                        paged
                            ? press(mateu, user, creating, JSON.convertValue(state, Map.class))
                            : ask(mateu, user, route, action, JSON.convertValue(state, Map.class)));
              } catch (RuntimeException | AssertionError failed) {
                is = "error: " + failed;
              }
              var of = how.split(",");
              var expected =
                  how.startsWith("loaded")
                      ? loaded(user, field, how)
                      : how.startsWith("removed") || (how.startsWith("untouched") && creating)
                          ? "saved null"
                          : how.startsWith("untouched")
                              ? one(user, "1", "Ana", "Palma", 1)
                              : expected(creating ? "create" : "save", user, field, of[0], of[1]);
              var row = String.join(",", action, user, field, how) + " = " + is;
              out.add(row + " = " + expected);
              var others = saved == null ? "" : creating ? " | others none" : " | others kept";
              if (paged
                  ? !isAsInAPage(is, expected, user, field, how, creating)
                  : !isAsExpected(
                      is, expected.startsWith("saved") ? expected + others : expected)) {
                wrong.add(row + " and not " + expected);
              }
            });
      }
    }
    if (System.getenv("WHICH_OBJECT_TABLE") != null) {
      Files.write(Path.of(System.getenv("WHICH_OBJECT_TABLE"), action + "-" + user + ".txt"), out);
    }
    assertEquals(FIELDS.size() * (WAYS.size() * IDS.size() + 2 + (paged ? 4 : 0)), out.size());
    assertEquals(List.of(), wrong, String.join("\n", wrong));
  }
}
