package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * {@code conformance/who-sees-what/places.json}, {@code subclasses}: a save changes neither the
 * class of what a record holds nor what is only of that class. Nobody has a role here.
 */
class SubclassesAreKeptSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().registerModule(new JavaTimeModule());
  private static final JsonNode KIN = table().get("subclasses");
  private static final List<Base> SAVED = new ArrayList<>();

  public static class Row {
    public String open;
  }

  public static class SubRow extends Row {
    public String extra;
  }

  public static class Pet {
    public String id;
    public String open;
  }

  public static class SubPet extends Pet {
    public String extra;
  }

  public static class Base implements Identifiable {
    public String id;
    public String name;
    public Pet one;
    public List<Pet> pets;
    public List<Row> noId;
    public Map<String, Pet> byKey;
    public List<List<Row>> grid;
    public List<Row> same;
    public List<List<Row>> sameGrid;
    public List<Object> any;

    @Override
    public String id() {
      return id;
    }
  }

  public static class Sub extends Base {
    public String extra;
  }

  @UI("/kin")
  public static class Kin extends AutoCrud<Base> {
    @Override
    public CrudStore<Base> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Base> findById(String id) {
          return id.equals("1") ? Optional.of(stored()) : Optional.empty();
        }

        @Override
        public String save(Base entity) {
          SAVED.add(entity);
          return entity.id();
        }

        @Override
        public List<Base> findAll() {
          return List.of(stored());
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  private static JsonNode table() {
    try {
      var root = Path.of("").toAbsolutePath();
      while (!Files.exists(root.resolve("conformance"))) {
        root = root.getParent();
      }
      return JSON.readTree(root.resolve("conformance/who-sees-what/places.json").toFile());
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
  }

  // ── the objects of the table ───────────────────────────────────────────────────────────────

  private static Row row(JsonNode says) {
    Row one = says.has("is") ? new SubRow() : new Row();
    one.open = says.get("open").asText();
    if (one instanceof SubRow sub) {
      sub.extra = says.get("extra").asText();
    }
    return one;
  }

  private static Pet pet(JsonNode says) {
    Pet one = says.has("is") ? new SubPet() : new Pet();
    one.id = says.get("id").asText();
    one.open = says.get("open").asText();
    if (one instanceof SubPet sub) {
      sub.extra = says.get("extra").asText();
    }
    return one;
  }

  private static <T> List<T> all(JsonNode says, java.util.function.Function<JsonNode, T> made) {
    var out = new ArrayList<T>();
    says.forEach(one -> out.add(made.apply(one)));
    return out;
  }

  private static Base stored() {
    var says = KIN.get("record");
    var one = new Sub();
    one.id = says.get("id").asText();
    one.name = says.get("name").asText();
    one.extra = says.get("extra").asText();
    one.one = pet(says.get("one"));
    one.pets = all(says.get("pets"), SubclassesAreKeptSyncTest::pet);
    one.noId = all(says.get("noId"), SubclassesAreKeptSyncTest::row);
    one.byKey = new java.util.LinkedHashMap<>(Map.of("k", pet(says.get("byKey").get("k"))));
    one.grid = all(says.get("grid"), rows -> all(rows, SubclassesAreKeptSyncTest::row));
    one.same = all(says.get("same"), SubclassesAreKeptSyncTest::row);
    one.sameGrid = all(says.get("sameGrid"), rows -> all(rows, SubclassesAreKeptSyncTest::row));
    one.any = all(says.get("any"), SubclassesAreKeptSyncTest::row);
    return one;
  }

  /** What is stored, as the table says it. */
  private static JsonNode said(Object value) {
    if (value instanceof List<?> list) {
      var out = JSON.createArrayNode();
      list.forEach(one -> out.add(said(one)));
      return out;
    }
    if (value instanceof Map<?, ?> map) {
      var out = JSON.createObjectNode();
      map.forEach((key, one) -> out.set(String.valueOf(key), said(one)));
      return out;
    }
    if (value instanceof Row || value instanceof Pet || value instanceof Base) {
      var out = JSON.createObjectNode();
      if (value instanceof SubRow || value instanceof SubPet || value instanceof Sub) {
        out.put("is", "sub");
      }
      for (var type = value.getClass(); type != Object.class; type = parentOf(type)) {
        for (var field : type.getDeclaredFields()) {
          try {
            out.set(field.getName(), said(field.get(value)));
          } catch (IllegalAccessException e) {
            throw new IllegalStateException(e);
          }
        }
      }
      return out;
    }
    return JSON.valueToTree(value);
  }

  @SuppressWarnings({"unchecked", "rawtypes"})
  private static Class<Object> parentOf(Class<?> type) {
    return (Class) type.getSuperclass();
  }

  // ── what the client does ───────────────────────────────────────────────────────────────────

  private static JsonNode ask(TestMateu mateu, String route, String action, JsonNode state) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute("/kin")
                .serverSideType(Kin.class.getName())
                .actionId(action)
                .initiatorComponentId("x")
                .componentState(JSON.convertValue(state, Map.class))
                .parameters(Map.of())
                .build(),
            TestIdentities.headersWithRoles("anyone")));
  }

  private static ObjectNode stateOf(JsonNode form) {
    var state = JSON.createObjectNode();
    for (var one : form.findValues("initialData")) {
      if (one.isObject() && one.has("pets")) {
        state.setAll((ObjectNode) one.deepCopy());
      }
    }
    assertTrue(state.has("pets"), form.toString());
    // what it says of the object once more, by the path of each field, is not what is edited here
    var names = new ArrayList<String>();
    state.fieldNames().forEachRemaining(names::add);
    names.stream().filter(key -> key.contains("-")).forEach(key -> state.remove(key));
    return state;
  }

  private static JsonNode shown(JsonNode says) {
    var out = says.deepCopy();
    for (var one : out.findParents("is")) {
      ((ObjectNode) one).remove(List.of("is", "extra"));
    }
    return out;
  }

  private static JsonNode at(JsonNode root, JsonNode path, int until) {
    var one = root;
    for (int i = 0; i < until; i++) {
      one = path.get(i).isInt() ? one.get(path.get(i).asInt()) : one.get(path.get(i).asText());
    }
    return one;
  }

  private static void apply(JsonNode change, JsonNode root) {
    if (change.has("order")) {
      var path = change.get("order").get(0);
      var list = (ArrayNode) at(root, path, path.size());
      var before = list.deepCopy();
      list.removeAll();
      change.get("order").get(1).forEach(i -> list.add(before.get(i.asInt())));
    }
    if (change.has("add")) {
      var path = change.get("add").get(0);
      ((ArrayNode) at(root, path, path.size())).add(change.get("add").get(1).deepCopy());
    }
    if (change.has("set")) {
      var path = change.get("set").get(0);
      ((ObjectNode) at(root, path, path.size() - 1))
          .set(path.get(path.size() - 1).asText(), change.get("set").get(1));
    }
  }

  static Stream<Arguments> cases() {
    return StreamSupport.stream(KIN.get("cases").spliterator(), false)
        .map(one -> Arguments.of(one.get("case").asText(), one));
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("cases")
  void aSaveKeepsTheClassOfWhatIsStored(String name, JsonNode one) {
    SAVED.clear();
    try (var mateu = TestMateu.withUis(Kin.class)) {
      var none = JSON.createObjectNode();
      var state = stateOf(ask(mateu, "/kin/1/edit", "", none));
      var expected = (ObjectNode) KIN.get("record").deepCopy();
      for (var key : List.of("byKey", "grid", "sameGrid")) {
        state.set(key, shown(expected.get(key)));
      }
      var any = expected.get("any").deepCopy();
      any.forEach(row -> ((ObjectNode) row).remove("is"));
      state.set("any", any);
      apply(one, state);
      apply(one, expected);
      if (one.has("named")) {
        for (var object : state.findParents("open")) {
          for (var key : List.of("is", "@class", "$type")) {
            ((ObjectNode) object).put(key, SubPet.class.getName());
          }
        }
      }
      var answer = ask(mateu, "/kin/1/edit", "save", state).toString();
      if (one.has("refused")) {
        assertEquals(0, SAVED.size());
        assertTrue(answer.contains("can't be told apart"), answer);
        return;
      }
      assertEquals(1, SAVED.size(), answer);
      assertEquals(expected, said(SAVED.get(0)));
    }
  }

  @Test
  void whatIsCreatedIsWhatItSays() {
    SAVED.clear();
    try (var mateu = TestMateu.withUis(Kin.class)) {
      var state = ((ObjectNode) KIN.get("created").deepCopy()).put("id", "2");
      var answer = ask(mateu, "/kin/new", "create", state);
      assertEquals(1, SAVED.size(), answer.toString());
      var said = said(SAVED.get(0));
      KIN.get("created")
          .fields()
          .forEachRemaining(f -> assertEquals(f.getValue(), said.get(f.getKey())));
    }
  }
}
