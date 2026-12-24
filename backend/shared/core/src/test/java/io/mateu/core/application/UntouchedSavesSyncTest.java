package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * conformance/who-sees-what/places.json, {@code untouched} and {@code address}: whoever may not see
 * or change something and saves what they were sent loses nothing of it, and the address does not
 * write it either.
 */
class UntouchedSavesSyncTest {

  private static final ObjectMapper JSON =
      new ObjectMapper()
          .registerModule(new JavaTimeModule())
          .configure(
              com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES,
              false)
          .disable(com.fasterxml.jackson.databind.SerializationFeature.FAIL_ON_EMPTY_BEANS);

  static final JsonNode TABLE = table();
  static final JsonNode UNTOUCHED = TABLE.get("untouched");
  static final List<JsonNode> SAVED = new ArrayList<>();

  private static JsonNode table() {
    try {
      var root = Path.of("").toAbsolutePath();
      while (!Files.isDirectory(root.resolve("conformance/who-sees-what"))) {
        root = root.getParent();
      }
      return JSON.readTree(root.resolve("conformance/who-sees-what/places.json").toFile());
    } catch (java.io.IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }

  private static <T extends Identifiable> CrudStore<T> storeOf(Class<T> type, JsonNode stored) {
    return storeOf(() -> JSON.convertValue(stored, type));
  }

  private static <T extends Identifiable> CrudStore<T> storeOf(
      java.util.function.Supplier<T> stored) {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return "1".equals(id) ? Optional.of(stored.get()) : Optional.empty();
      }

      @Override
      public String save(T entity) {
        SAVED.add(JSON.valueToTree(entity));
        return entity.id();
      }

      @Override
      public List<T> findAll() {
        return List.of(findById("1").orElseThrow());
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  public static class Part implements Identifiable {
    public String id = "";
    public String open = "";
    public String own = "own-new";
    public String fixed = "fixed-new";

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/own-page")
  public static class RoutedPart extends Part {}

  public static class CodedPart implements Identifiable {
    public String id = "";
    public String open = "";

    @EyesOnly(roles = "boss")
    public String own = "own-new";

    @ReadOnlyUnless(roles = "boss")
    public String fixed = "fixed-new";

    @Override
    public String id() {
      return id;
    }
  }

  public static class PlainMiddle {
    public String note;
    public Part held;
  }

  public static class PlainGroup {
    public String id;
    public List<Part> many;
  }

  public static class PlainRecord implements Identifiable {
    public String id;
    public String name;
    public Part held;
    public List<Part> rows;
    public PlainMiddle mid;
    public Map<String, Part> byKey;
    public Part gone;
    public List<PlainGroup> groups;
    public List<List<Part>> table;

    @Override
    public String toString() {
      return JSON.valueToTree(this).toString();
    }

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/saved-plain")
  public static class PlainCrud extends AutoCrud<PlainRecord> {
    @Override
    public CrudStore<PlainRecord> store() {
      return storeOf(PlainRecord.class, UNTOUCHED.get("record"));
    }
  }

  @UI("/itself-plain")
  @io.mateu.uidl.annotations.InlineEditing
  public static class PlainItself extends AutoCrud<Part> {
    @Override
    public CrudStore<Part> store() {
      return storeOf(Part.class, UNTOUCHED.get("itself").get("record"));
    }
  }

  @UI("/drawer-plain")
  public static class PlainDrawer extends PlainItself {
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
  }

  public static class RoutedMiddle {
    public String note;
    public RoutedPart held;
  }

  public static class RoutedGroup {
    public String id;
    public List<RoutedPart> many;
  }

  public static class RoutedRecord implements Identifiable {
    public String id;
    public String name;
    public RoutedPart held;
    public List<RoutedPart> rows;
    public RoutedMiddle mid;
    public Map<String, RoutedPart> byKey;
    public RoutedPart gone;
    public List<RoutedGroup> groups;
    public List<List<RoutedPart>> table;

    @Override
    public String toString() {
      return JSON.valueToTree(this).toString();
    }

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/saved-routed")
  public static class RoutedCrud extends AutoCrud<RoutedRecord> {
    @Override
    public CrudStore<RoutedRecord> store() {
      return storeOf(RoutedRecord.class, UNTOUCHED.get("record"));
    }
  }

  @UI("/itself-routed")
  @io.mateu.uidl.annotations.InlineEditing
  public static class RoutedItself extends AutoCrud<RoutedPart> {
    @Override
    public CrudStore<RoutedPart> store() {
      return storeOf(RoutedPart.class, UNTOUCHED.get("itself").get("record"));
    }
  }

  @UI("/drawer-routed")
  public static class RoutedDrawer extends RoutedItself {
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
  }

  public static class CodedMiddle {
    public String note;
    public CodedPart held;
  }

  public static class CodedGroup {
    public String id;
    public List<CodedPart> many;
  }

  public static class CodedRecord implements Identifiable {
    public String id;
    public String name;
    public CodedPart held;
    public List<CodedPart> rows;
    public CodedMiddle mid;
    public Map<String, CodedPart> byKey;
    public CodedPart gone;
    public List<CodedGroup> groups;
    public List<List<CodedPart>> table;

    @Override
    public String toString() {
      return JSON.valueToTree(this).toString();
    }

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/saved-coded")
  public static class CodedCrud extends AutoCrud<CodedRecord> {
    @Override
    public CrudStore<CodedRecord> store() {
      return storeOf(CodedRecord.class, UNTOUCHED.get("record"));
    }
  }

  @UI("/itself-coded")
  @io.mateu.uidl.annotations.InlineEditing
  public static class CodedItself extends AutoCrud<CodedPart> {
    @Override
    public CrudStore<CodedPart> store() {
      return storeOf(CodedPart.class, UNTOUCHED.get("itself").get("record"));
    }
  }

  @UI("/drawer-coded")
  public static class CodedDrawer extends CodedItself {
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
  }

  public static class NoId {
    public String open = "";
    public String own = "own-new";
    public String fixed = "fixed-new";
  }

  @UI("/own-page")
  public static class RoutedNoId extends NoId {}

  public static class CodedNoId {
    public String open = "";

    @EyesOnly(roles = "boss")
    public String own = "own-new";

    @ReadOnlyUnless(roles = "boss")
    public String fixed = "fixed-new";
  }

  public static class Sub extends Part {
    public String extra = "extra-new";
  }

  public static class SubOfSub extends Sub {}

  public static class RoutedSub extends RoutedPart {
    public String extra = "extra-new";
  }

  public static class RoutedSubOfSub extends RoutedSub {}

  public static class CodedSub extends CodedPart {
    public String extra = "extra-new";
  }

  public static class CodedSubOfSub extends CodedSub {}

  public static class PlainLines implements Identifiable {
    public String id = "1";
    public String name = "lines";
    public List<NoId> lines = new ArrayList<>();

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/lines-plain")
  public static class PlainLinesCrud extends AutoCrud<PlainLines> {
    @Override
    public CrudStore<PlainLines> store() {
      return storeOf(
          () -> {
            var one = new PlainLines();
            UNTOUCHED
                .get("noId")
                .get("rows")
                .forEach(row -> one.lines.add(JSON.convertValue(row, NoId.class)));
            return one;
          });
    }
  }

  public static class PlainFamily implements Identifiable {
    public String id = "1";
    public String name = "family";
    public Part held;
    public List<Part> lines = new ArrayList<>();

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/family-plain")
  public static class PlainFamilyCrud extends AutoCrud<PlainFamily> {
    @Override
    public CrudStore<PlainFamily> store() {
      return storeOf(
          () -> {
            var said = UNTOUCHED.get("inherited");
            var one = new PlainFamily();
            one.held = JSON.convertValue(said.get("held"), SubOfSub.class);
            one.lines.add(JSON.convertValue(said.get("lines").get(0), Part.class));
            one.lines.add(JSON.convertValue(said.get("lines").get(1), Sub.class));
            one.lines.add(JSON.convertValue(said.get("lines").get(2), SubOfSub.class));
            return one;
          });
    }
  }

  @UI("/heir-plain")
  public static class PlainHeirCrud extends AutoCrud<Sub> {
    @Override
    public CrudStore<Sub> store() {
      return storeOf(() -> JSON.convertValue(UNTOUCHED.get("inherited").get("record"), Sub.class));
    }
  }

  public static class RoutedLines implements Identifiable {
    public String id = "1";
    public String name = "lines";
    public List<RoutedNoId> lines = new ArrayList<>();

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/lines-routed")
  public static class RoutedLinesCrud extends AutoCrud<RoutedLines> {
    @Override
    public CrudStore<RoutedLines> store() {
      return storeOf(
          () -> {
            var one = new RoutedLines();
            UNTOUCHED
                .get("noId")
                .get("rows")
                .forEach(row -> one.lines.add(JSON.convertValue(row, RoutedNoId.class)));
            return one;
          });
    }
  }

  public static class RoutedFamily implements Identifiable {
    public String id = "1";
    public String name = "family";
    public RoutedPart held;
    public List<RoutedPart> lines = new ArrayList<>();

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/family-routed")
  public static class RoutedFamilyCrud extends AutoCrud<RoutedFamily> {
    @Override
    public CrudStore<RoutedFamily> store() {
      return storeOf(
          () -> {
            var said = UNTOUCHED.get("inherited");
            var one = new RoutedFamily();
            one.held = JSON.convertValue(said.get("held"), RoutedSubOfSub.class);
            one.lines.add(JSON.convertValue(said.get("lines").get(0), RoutedPart.class));
            one.lines.add(JSON.convertValue(said.get("lines").get(1), RoutedSub.class));
            one.lines.add(JSON.convertValue(said.get("lines").get(2), RoutedSubOfSub.class));
            return one;
          });
    }
  }

  @UI("/heir-routed")
  public static class RoutedHeirCrud extends AutoCrud<RoutedSub> {
    @Override
    public CrudStore<RoutedSub> store() {
      return storeOf(
          () -> JSON.convertValue(UNTOUCHED.get("inherited").get("record"), RoutedSub.class));
    }
  }

  public static class CodedLines implements Identifiable {
    public String id = "1";
    public String name = "lines";
    public List<CodedNoId> lines = new ArrayList<>();

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/lines-coded")
  public static class CodedLinesCrud extends AutoCrud<CodedLines> {
    @Override
    public CrudStore<CodedLines> store() {
      return storeOf(
          () -> {
            var one = new CodedLines();
            UNTOUCHED
                .get("noId")
                .get("rows")
                .forEach(row -> one.lines.add(JSON.convertValue(row, CodedNoId.class)));
            return one;
          });
    }
  }

  public static class CodedFamily implements Identifiable {
    public String id = "1";
    public String name = "family";
    public CodedPart held;
    public List<CodedPart> lines = new ArrayList<>();

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/family-coded")
  public static class CodedFamilyCrud extends AutoCrud<CodedFamily> {
    @Override
    public CrudStore<CodedFamily> store() {
      return storeOf(
          () -> {
            var said = UNTOUCHED.get("inherited");
            var one = new CodedFamily();
            one.held = JSON.convertValue(said.get("held"), CodedSubOfSub.class);
            one.lines.add(JSON.convertValue(said.get("lines").get(0), CodedPart.class));
            one.lines.add(JSON.convertValue(said.get("lines").get(1), CodedSub.class));
            one.lines.add(JSON.convertValue(said.get("lines").get(2), CodedSubOfSub.class));
            return one;
          });
    }
  }

  @UI("/heir-coded")
  public static class CodedHeirCrud extends AutoCrud<CodedSub> {
    @Override
    public CrudStore<CodedSub> store() {
      return storeOf(
          () -> JSON.convertValue(UNTOUCHED.get("inherited").get("record"), CodedSub.class));
    }
  }

  private static final Class<?>[] VIEWS = {
    PlainLinesCrud.class,
    PlainFamilyCrud.class,
    PlainHeirCrud.class,
    RoutedLinesCrud.class,
    RoutedFamilyCrud.class,
    RoutedHeirCrud.class,
    CodedLinesCrud.class,
    CodedFamilyCrud.class,
    CodedHeirCrud.class,
    RoutedPart.class,
    PlainCrud.class,
    RoutedCrud.class,
    CodedCrud.class,
    PlainItself.class,
    RoutedItself.class,
    CodedItself.class,
    PlainDrawer.class,
    RoutedDrawer.class,
    CodedDrawer.class,
    Located.class,
    LocatedCoded.class,
    LocatedOrders.class,
    RoomsOf.class,
    NullNum.class,
    EmptyNum.class,
    ZeroNum.class,
    FiveNum.class
  };

  /** One view answers at the guard's own route: the one the test is about. */
  private static Class<?>[] viewsWith(String type) {
    return Stream.of(VIEWS)
        .map(
            view ->
                view == RoutedPart.class && type.equals(RoutedNoId.class.getName())
                    ? RoutedNoId.class
                    : view)
        .toArray(Class<?>[]::new);
  }

  @TempDir Path dir;

  private interface Work {
    void with(TestMateu mateu) throws Exception;
  }

  private void over(JsonNode files, String type, Work work) {
    io.mateu.core.application.runaction.PartialRegistry.instance().reset();
    io.mateu.core.infra.security.ClientLockedFields.reset();
    var written = new HashMap<String, String>();
    files
        .fields()
        .forEachRemaining(
            f ->
                written.put(
                    f.getKey(),
                    f.getValue().asText().replace("{page}", type).replace("{class}", type)));
    if (written.isEmpty()) {
      written.put("none.yaml", "layout: {type: Text, text: x}\n");
    }
    SpecsDir.write(dir, written);
    SpecsDir.over(
        dir,
        cl -> {
          try (var mateu = TestMateu.withUis(viewsWith(type))) {
            work.with(mateu);
            return null;
          } catch (Exception e) {
            throw new IllegalStateException(e);
          }
        });
  }

  private static JsonNode ask(
      TestMateu mateu,
      String role,
      String route,
      String type,
      String action,
      JsonNode state,
      Map<String, Object> with) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute("/" + route.split("[/?]")[1])
                .serverSideType(type)
                .actionId(action)
                .initiatorComponentId("x")
                .componentState(JSON.convertValue(state, Map.class))
                .parameters(with)
                .build(),
            TestIdentities.headersWithRoles(role),
            queryOf(route)));
  }

  private static Map<String, String> queryOf(String route) {
    var out = new HashMap<String, String>();
    if (route.contains("?")) {
      for (var one : route.split("[?]")[1].split("&")) {
        out.put(one.split("=")[0], one.split("=")[1]);
      }
    }
    return out;
  }

  static Stream<JsonNode> guards() {
    var coded = JSON.createObjectNode().put("guard", "the roles in the code").put("class", "Coded");
    coded.putObject("files");
    return Stream.concat(
        Stream.of(coded),
        StreamSupport.stream(TABLE.get("anyRoute").get("guards").spliterator(), false)
            .filter(g -> !g.has("only") && g.path("hosted").asBoolean(true)));
  }

  static Stream<Arguments> saves() {
    return guards()
        .flatMap(
            g ->
                StreamSupport.stream(UNTOUCHED.get("cases").spliterator(), false)
                    .map(c -> Arguments.of(g.get("guard").asText(), c.get("case").asText(), g, c)));
  }

  private static String kindOf(JsonNode guard) {
    var said = guard.get("class").asText();
    return said.equals("Coded") ? said : said.equals("page") ? "Plain" : "Routed";
  }

  private static String part(String kind) {
    return (kind.equals("Plain")
            ? Part.class
            : kind.equals("Routed") ? RoutedPart.class : CodedPart.class)
        .getName();
  }

  private static String view(String name) {
    return UntouchedSavesSyncTest.class.getName() + "$" + name;
  }

  private static JsonNode shown(JsonNode value, String role) {
    var out = value.deepCopy();
    if (role.equals("staff")) {
      out.findParents("own").forEach(one -> ((ObjectNode) one).remove("own"));
    }
    return out;
  }

  private static JsonNode step(JsonNode at, JsonNode key) {
    return at == null ? null : key.isInt() ? at.get(key.asInt()) : at.get(key.asText());
  }

  private static JsonNode at(JsonNode root, List<JsonNode> path) {
    for (var key : path) {
      root = step(root, key);
    }
    return root;
  }

  private static String flat(List<JsonNode> path) {
    return String.join("-", path.stream().map(JsonNode::asText).toList());
  }

  /** The case's change, in what is posted and in what is to be stored. */
  private static void apply(JsonNode c, ObjectNode state, ObjectNode expected, String role) {
    if (c.has("set")) {
      var path = new ArrayList<JsonNode>();
      c.get("set").get(0).forEach(path::add);
      var value = c.get("set").get(1);
      var last = path.get(path.size() - 1).asText();
      for (var root : List.of(state, expected)) {
        ((ObjectNode) at(root, path.subList(0, path.size() - 1))).set(last, value);
      }
      // a nested form's inputs edit their own key, at the level they are drawn in
      for (var i = 0; i < path.size() - 1; i++) {
        if (at(state, path.subList(0, i)) instanceof ObjectNode holder
            && holder.has(flat(path.subList(i, path.size())))) {
          holder.set(flat(path.subList(i, path.size())), value);
        }
      }
    }
    if (c.has("order")) {
      var path = new ArrayList<JsonNode>();
      c.get("order").get(0).forEach(path::add);
      for (var root : List.of(state, expected)) {
        var rows = (ArrayNode) at(root, path);
        var were = rows.deepCopy();
        rows.removeAll();
        c.get("order").get(1).forEach(i -> rows.add(were.get(i.asInt())));
      }
    }
    if (c.has("add")) {
      var path = new ArrayList<JsonNode>();
      c.get("add").get(0).forEach(path::add);
      var row = (ObjectNode) c.get("add").get(1);
      ((ArrayNode) at(state, path)).add(row.deepCopy());
      var kept = row.deepCopy();
      if (role.equals("staff")) {
        kept.setAll((ObjectNode) UNTOUCHED.get("fresh"));
      }
      ((ArrayNode) at(expected, path)).add(kept);
    }
  }

  @ParameterizedTest(name = "{0} | {1}")
  @MethodSource("saves")
  void whatIsNotShownIsNotLost(String guard, String name, JsonNode g, JsonNode c) {
    var kind = kindOf(g);
    var route = "/saved-" + kind.toLowerCase() + "/1/edit";
    over(
        g.get("files"),
        part(kind),
        mateu -> {
          for (var role : List.of("staff", "boss")) {
            var form =
                ask(mateu, role, route, view(kind + "Crud"), "", JSON.createObjectNode(), Map.of());
            var state = JSON.createObjectNode();
            for (var key : List.of("initialData", "state")) {
              for (var one : form.findValues(key)) {
                if (one.isObject() && one.has("name") && one.has("id")) {
                  state.setAll((ObjectNode) one.deepCopy());
                }
              }
            }
            assertTrue(state.has("name"), "the form: " + form);
            if (role.equals("staff")) {
              assertTrue(!state.toString().contains("own-"), "not theirs: " + state);
            }
            var expected = (ObjectNode) UNTOUCHED.get("record").deepCopy();
            // what has no form of its own: a client that says it says what it was shown of it
            for (var key : List.of("byKey", "table", "held", "mid", "rows", "groups")) {
              if (!state.has(key)) {
                state.set(key, shown(expected.get(key), role));
              }
            }
            if (!(state.get("mid").get("held") instanceof ObjectNode)) {
              ((ObjectNode) state.get("mid"))
                  .set("held", shown(expected.get("mid").get("held"), role));
            }
            apply(c, state, expected, role);
            SAVED.clear();
            var answer = ask(mateu, role, route, view(kind + "Crud"), "save", state, Map.of());
            assertEquals(1, SAVED.size(), answer.toString());
            assertEquals(expected.toPrettyString(), SAVED.get(0).toPrettyString(), role);
          }
        });
  }

  static Stream<Arguments> runs() {
    return guards()
        .flatMap(
            g ->
                StreamSupport.stream(UNTOUCHED.get("itself").get("runs").spliterator(), false)
                    .map(run -> Arguments.of(g.get("guard").asText(), run.asText(), g)));
  }

  @ParameterizedTest(name = "{0} | {1}")
  @MethodSource("runs")
  void theRecordOfACrudKeepsWhatItsReaderMayNotChange(String guard, String run, JsonNode g) {
    var kind = kindOf(g);
    var drawer = run.equals("save-and-next");
    var at = (drawer ? "/drawer-" : "/itself-") + kind.toLowerCase();
    var type = view(kind + (drawer ? "Drawer" : "Itself"));
    over(
        g.get("files"),
        part(kind),
        mateu -> {
          var record = (ObjectNode) UNTOUCHED.get("itself").get("record");
          var sent = record.deepCopy();
          sent.put("open", "changed").put("own", "forged").put("fixed", "forged");
          for (var role : List.of("staff", "boss")) {
            SAVED.clear();
            var answer =
                switch (run) {
                  case "update-row" ->
                      ask(
                          mateu,
                          role,
                          at,
                          type,
                          run,
                          JSON.createObjectNode(),
                          Map.of("_editedRow", JSON.convertValue(sent, Map.class)));
                  case "create" ->
                      ask(
                          mateu,
                          role,
                          at + "/new",
                          type,
                          run,
                          sent.deepCopy().put("id", "2"),
                          Map.of());
                  default -> ask(mateu, role, at + "/1/edit", type, run, sent, Map.of());
                };
            assertEquals(1, SAVED.size(), role + ": " + answer);
            var saved = SAVED.get(0);
            var kept = run.equals("create") ? UNTOUCHED.get("fresh") : record;
            assertEquals("changed", saved.get("open").asText());
            for (var key : List.of("own", "fixed")) {
              assertEquals(
                  role.equals("boss") ? "forged" : kept.get(key).asText(),
                  saved.get(key).asText(),
                  role + " " + key);
            }
          }
        });
  }

  private static ObjectNode stateOf(JsonNode form) {
    var state = JSON.createObjectNode();
    for (var key : List.of("initialData", "state")) {
      for (var one : form.findValues(key)) {
        if (one.isObject() && one.has("id")) {
          state.setAll((ObjectNode) one.deepCopy());
        }
      }
    }
    return state;
  }

  static Stream<Arguments> noIds() {
    return guards()
        .flatMap(
            g ->
                StreamSupport.stream(UNTOUCHED.get("noId").get("runs").spliterator(), false)
                    .map(
                        run ->
                            Arguments.of(
                                g.get("guard").asText(), run.get("case").asText(), g, run)));
  }

  @ParameterizedTest(name = "{0} | {1}")
  @MethodSource("noIds")
  void aRowWithoutIdIsNotTakenForAnother(String guard, String name, JsonNode g, JsonNode run) {
    var kind = kindOf(g);
    var type =
        kind.equals("Plain")
            ? NoId.class
            : kind.equals("Routed") ? RoutedNoId.class : CodedNoId.class;
    var route = "/lines-" + kind.toLowerCase() + "/1/edit";
    over(
        g.get("files"),
        type.getName(),
        mateu -> {
          for (var role : List.of("staff", "boss")) {
            var state =
                stateOf(
                    ask(
                        mateu,
                        role,
                        route,
                        view(kind + "LinesCrud"),
                        "",
                        JSON.createObjectNode(),
                        Map.of()));
            var were = (ArrayNode) state.get("lines").deepCopy();
            var sent = state.putArray("lines");
            var expected = JSON.createArrayNode();
            for (var row : run.get("rows")) {
              var at = row.get(0).asInt();
              var one = (ObjectNode) were.get(at).deepCopy();
              var kept = (ObjectNode) UNTOUCHED.get("noId").get("rows").get(at).deepCopy();
              if (row.has(1)) {
                one.setAll((ObjectNode) row.get(1));
                kept.setAll((ObjectNode) row.get(1));
              }
              sent.add(one);
              expected.add(kept);
            }
            SAVED.clear();
            var answer = ask(mateu, role, route, view(kind + "LinesCrud"), "save", state, Map.of());
            if (role.equals("staff") && run.path("refused").asBoolean()) {
              assertEquals(0, SAVED.size(), "refused: " + SAVED);
              assertTrue(answer.toString().contains("can't be told apart"), answer.toString());
            } else {
              assertEquals(1, SAVED.size(), role + ": " + answer);
              assertEquals(
                  expected.toPrettyString(), SAVED.get(0).get("lines").toPrettyString(), role);
            }
          }
        });
  }

  static Stream<Arguments> families() {
    return guards().map(g -> Arguments.of(g.get("guard").asText(), g));
  }

  private static void change(ObjectNode one) {
    one.put("open", "changed").put("own", "forged").put("fixed", "forged");
    if (one.has("extra")) {
      one.put("extra", "forged");
    }
  }

  private static JsonNode kept(JsonNode stored, String role) {
    var one = (ObjectNode) stored.deepCopy();
    one.put("open", "changed");
    if (role.equals("boss")) {
      change(one);
    }
    return one;
  }

  /** What is said of a class is said of the ones that extend it, wherever they are. */
  @ParameterizedTest(name = "{0}")
  @MethodSource("families")
  void aSubclassKeepsWhatItsParentKeeps(String guard, JsonNode g) {
    var kind = kindOf(g);
    var said = UNTOUCHED.get("inherited");
    var files = (ObjectNode) g.get("files").deepCopy();
    var sub =
        (kind.equals("Plain")
                ? Sub.class
                : kind.equals("Routed") ? RoutedSub.class : CodedSub.class)
            .getName();
    said.get("sub")
        .fields()
        .forEachRemaining(f -> files.put(f.getKey(), f.getValue().asText().replace("{sub}", sub)));
    over(
        files,
        part(kind),
        mateu -> {
          for (var role : List.of("staff", "boss")) {
            for (var crud : List.of("Family", "Heir")) {
              var route = "/" + crud.toLowerCase() + "-" + kind.toLowerCase();
              var type = view(kind + crud + "Crud");
              for (var at : List.of("", "/1", "/1/edit")) {
                var answer =
                    ask(
                        mateu,
                        role,
                        route + at,
                        type,
                        at.isEmpty() ? "search" : "",
                        JSON.createObjectNode().put("size", 10),
                        Map.of());
                if (role.equals("staff")) {
                  assertTrue(!answer.toString().contains("own-"), at + ": " + answer);
                }
              }
              var record = crud.equals("Heir");
              var state =
                  stateOf(
                      ask(
                          mateu,
                          role,
                          route + "/1/edit",
                          type,
                          "",
                          JSON.createObjectNode(),
                          Map.of()));
              if (record) {
                change(state);
                state.put("extra", "forged");
              } else {
                if (!(state.get("held") instanceof ObjectNode)) {
                  state.set("held", shown(said.get("held"), role));
                }
                state
                    .fieldNames()
                    .forEachRemaining(name -> assertTrue(!name.startsWith("own"), name));
                var flat = new ArrayList<String>();
                state.fieldNames().forEachRemaining(flat::add);
                flat.stream().filter(name -> name.startsWith("held-")).forEach(state::remove);
                change((ObjectNode) state.get("held"));
                state.get("lines").forEach(one -> change((ObjectNode) one));
              }
              SAVED.clear();
              var answer = ask(mateu, role, route + "/1/edit", type, "save", state, Map.of());
              assertEquals(1, SAVED.size(), role + ": " + answer);
              if (record) {
                assertEquals(
                    kept(said.get("record"), role).toPrettyString(),
                    SAVED.get(0).toPrettyString(),
                    role);
              } else {
                assertEquals(
                    kept(said.get("held"), role).toPrettyString(),
                    SAVED.get(0).get("held").toPrettyString(),
                    role);
                var lines = JSON.createArrayNode();
                said.get("lines").forEach(one -> lines.add(kept(one, role)));
                assertEquals(
                    lines.toPrettyString(), SAVED.get(0).get("lines").toPrettyString(), role);
              }
            }
          }
        });
  }

  static Stream<Arguments> searches() {
    return guards().map(g -> Arguments.of(g.get("guard").asText(), g));
  }

  /** The box searches what the list shows everybody: a guess of what is hidden finds nothing. */
  @ParameterizedTest(name = "{0}")
  @MethodSource("searches")
  void aHiddenValueIsNotFoundByItsText(String guard, JsonNode g) {
    var kind = kindOf(g);
    over(
        g.get("files"),
        part(kind),
        mateu -> {
          for (var role : List.of("staff", "boss")) {
            for (var crud : List.of("Itself", "Crud")) {
              var at = (crud.equals("Crud") ? "/saved-" : "/itself-") + kind.toLowerCase();
              var open = crud.equals("Crud") ? "REC" : "o1";
              for (var text : List.of(open, "own-1", "own-7")) {
                var answer =
                    ask(
                        mateu,
                        role,
                        at,
                        view(kind + crud),
                        "search",
                        JSON.createObjectNode().put("searchText", text).put("size", 10),
                        Map.of());
                var found = answer.findValue("totalElements");
                assertTrue(found != null, answer.toString());
                assertEquals(
                    text.equals(open) ? 1 : 0, found.asInt(), role + " " + at + " " + text);
              }
            }
          }
        });
  }

  public static class NumOfText {
    public String num;
  }

  public static class NumOfNumber {
    public int num;
  }

  public static class NumRows implements io.mateu.uidl.interfaces.Listing<Shown> {
    public String num;

    @Override
    public io.mateu.uidl.data.ListingData<Shown> search(
        io.mateu.uidl.data.SearchRequest request,
        io.mateu.uidl.interfaces.HttpRequest httpRequest) {
      shown = num;
      return io.mateu.uidl.data.ListingData.from(List.of(new Shown("1")));
    }
  }

  @UI("/num-null")
  public static class NullNum extends NumOfText {
    @io.mateu.uidl.annotations.Subresource(context = "num=num")
    public NumRows rows;

    @Button
    public Message store() {
      return new Message("num=" + num + ".");
    }
  }

  @UI("/num-empty")
  public static class EmptyNum extends NullNum {
    public EmptyNum() {
      num = "";
    }
  }

  @UI("/num-zero")
  public static class ZeroNum extends NumOfNumber {
    @io.mateu.uidl.annotations.Subresource(context = "num=num")
    public NumRows rows;

    @Button
    public Message store() {
      return new Message("num=" + num + ".");
    }
  }

  @UI("/num-five")
  public static class FiveNum extends ZeroNum {
    public FiveNum() {
      num = 5;
    }
  }

  private static String listed(TestMateu mateu, String route, Class<?> type) {
    var none = JSON.createObjectNode();
    var page = ask(mateu, "staff", route, type.getName(), "", none, Map.of());
    var list =
        page.findParents("serverSideType").stream()
            .filter(c -> c.path("serverSideType").asText().equals(NumRows.class.getName()))
            .filter(c -> c.path("initialData").isObject())
            .findFirst()
            .orElseThrow(() -> new AssertionError(page.toString()));
    shown = "not asked";
    ask(
        mateu,
        "staff",
        list.path("route").asText(),
        NumRows.class.getName(),
        "search",
        list.get("initialData"),
        Map.of("page", 0, "size", 10));
    return shown;
  }

  /** {@code address.lists}: what the path says of what the class of the page leaves empty. */
  @ParameterizedTest
  @org.junit.jupiter.params.provider.ValueSource(
      classes = {NullNum.class, EmptyNum.class, ZeroNum.class, FiveNum.class})
  void theAddressSaysWhatTheListOfANewPageIsAbout(Class<?> type) {
    var said = TABLE.get("address").get("lists");
    var kept = type == FiveNum.class;
    var base = NumOfNumber.class.isAssignableFrom(type) ? NumOfNumber.class : NumOfText.class;
    var files = (ObjectNode) said.get("files").deepCopy();
    said.get("files")
        .fields()
        .forEachRemaining(
            f -> files.put(f.getKey(), f.getValue().asText().replace("{base}", base.getName())));
    over(
        files,
        type.getName(),
        mateu -> {
          for (var route : said.get("asks")) {
            var wanted = kept ? said.get("kept").asText() : "7";
            assertEquals(wanted, listed(mateu, route.asText(), type), route.asText());
            var sent = JSON.createObjectNode().put("num", "9");
            var answer =
                ask(mateu, "staff", route.asText(), type.getName(), "store", sent, Map.of());
            assertTrue(answer.toString().contains("num=" + wanted + "."), answer.toString());
          }
          var open = said.get("open").asText();
          assertNotEquals("9", listed(mateu, open, type), open);
          var sent = JSON.createObjectNode().put("num", "9");
          var answer = ask(mateu, "staff", open, type.getName(), "store", sent, Map.of());
          assertTrue(!answer.toString().contains("num=9"), answer.toString());
        });
  }

  static String shown;

  public record Shown(String id) {}

  public static class Rows implements io.mateu.uidl.interfaces.Listing<Shown> {
    public String about;
    public int num;

    @Override
    public io.mateu.uidl.data.ListingData<Shown> search(
        io.mateu.uidl.data.SearchRequest request,
        io.mateu.uidl.interfaces.HttpRequest httpRequest) {
      shown = about + "/" + num;
      return io.mateu.uidl.data.ListingData.from(List.of(new Shown("1")));
    }
  }

  /** Its list is about what the address names. */
  @UI("/rooms-of/:about/:num/:given")
  public static class RoomsOf {
    public String about = "";
    public int num;
    public String given = "server";

    @io.mateu.uidl.annotations.Subresource(context = {"about=about", "num=num"})
    public Rows rows;

    @Button
    public Message store() {
      return new Message("stored " + about + "/" + num + "/" + given + ".");
    }
  }

  /** The path fills what the class leaves empty, for its list too; not what it says itself. */
  @org.junit.jupiter.api.Test
  void aListIsAboutWhatThePathSays() {
    var files = JSON.createObjectNode();
    files.put(
        "rooms.yaml",
        "viewModel: '{page}'\nlayout:\n  type: VerticalLayout\n  content:\n"
            + "    - {type: FormField, id: about, dataType: string, readOnlyUnless: {roles: [boss]}}\n"
            + "    - {type: FormField, id: num, dataType: integer, readOnlyUnless: {roles: [boss]}}\n"
            + "    - {type: FormField, id: given, dataType: string, readOnlyUnless: {roles: [boss]}}\n");
    over(
        files,
        RoomsOf.class.getName(),
        mateu -> {
          for (var role : List.of("staff", "boss")) {
            var at = "/rooms-of/7/5/forged";
            var page =
                ask(
                    mateu,
                    role,
                    at,
                    RoomsOf.class.getName(),
                    "",
                    JSON.createObjectNode(),
                    Map.of());
            var list =
                page.findParents("serverSideType").stream()
                    .filter(c -> c.path("serverSideType").asText().equals(Rows.class.getName()))
                    .filter(c -> c.path("initialData").isObject())
                    .findFirst()
                    .orElseThrow(() -> new AssertionError(page.toString()));
            shown = null;
            var answer =
                ask(
                    mateu,
                    role,
                    list.path("route").asText(),
                    Rows.class.getName(),
                    "search",
                    list.get("initialData"),
                    Map.of("page", 0, "size", 10));
            assertEquals("7/5", shown, role + ": " + answer);
            if (role.equals("staff")) {
              var stored =
                  ask(
                      mateu,
                      role,
                      at + "?num=9&given=forged",
                      RoomsOf.class.getName(),
                      "store",
                      JSON.createObjectNode()
                          .put("about", "9")
                          .put("num", 9)
                          .put("given", "forged"),
                      Map.of());
              assertTrue(stored.toString().contains("stored 7/5/server."), stored.toString());
            }
          }
        });
  }

  public static class LocatedOrder implements Identifiable {
    public String id = "";
    public String name = "";
    public String parent = "";
    public Integer count;
    public int size;

    @Override
    public String id() {
      return id;
    }
  }

  static LocatedOrder order;

  /** Opened under the parent its address names. */
  @UI("/cust/:parent/orders")
  public static class LocatedOrders extends AutoCrud<LocatedOrder> {
    public String parent;

    @Override
    public CrudStore<LocatedOrder> store() {
      return new CrudStore<>() {
        @Override
        public Optional<LocatedOrder> findById(String id) {
          return Optional.of(order);
        }

        @Override
        public String save(LocatedOrder entity) {
          SAVED.add(JSON.valueToTree(entity));
          return entity.id();
        }

        @Override
        public List<LocatedOrder> findAll() {
          return List.of(order);
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  /** A stored zero, or an empty text, is a value: only what is not there is empty. */
  @ParameterizedTest
  @org.junit.jupiter.params.provider.ValueSource(strings = {"7", "", "none"})
  void aRecordIsNotTakenToAnotherParent(String held) {
    order = new LocatedOrder();
    order.id = "5";
    order.name = "n";
    order.parent = held.equals("none") ? null : held;
    order.count = 0;
    var files = JSON.createObjectNode();
    files.put(
        "order.yaml",
        "viewModel: '{page}'\nlayout:\n  type: VerticalLayout\n  content:\n"
            + "    - {type: FormField, id: name, dataType: string}\n"
            + "    - {type: FormField, id: parent, dataType: string, readOnlyUnless: {roles: [boss]}}\n"
            + "    - {type: FormField, id: count, dataType: integer, readOnlyUnless: {roles: [boss]}}\n"
            + "    - {type: FormField, id: size, dataType: integer, readOnlyUnless: {roles: [boss]}}\n");
    over(
        files,
        LocatedOrder.class.getName(),
        mateu -> {
          SAVED.clear();
          var sent =
              JSON.createObjectNode()
                  .put("id", "5")
                  .put("name", "m")
                  .put("parent", "9")
                  .put("count", 4)
                  .put("size", 4);
          var answer =
              ask(
                  mateu,
                  "staff",
                  "/cust/8/orders/5/edit?count=4&size=4",
                  view("LocatedOrders"),
                  "save",
                  sent,
                  Map.of());
          assertEquals(1, SAVED.size(), answer.toString());
          var saved = SAVED.get(0);
          assertEquals("m", saved.get("name").asText());
          var parent = saved.get("parent");
          if (held.equals("none")) {
            assertTrue(parent.isNull() || parent.asText().equals("8"), "parent: " + parent);
          } else {
            assertEquals(held, parent.asText());
          }
          assertEquals(0, saved.get("count").asInt());
          assertEquals(0, saved.get("size").asInt());
        });
  }

  @UI("/located-page")
  public static class Located {
    public String open = "";
    public String parent = "";
    public String fixed = "server";
    public String memo = "";

    @Button
    public Message store() {
      return new Message("stored parent=" + parent + "; fixed=" + fixed + "; memo=" + memo + ".");
    }
  }

  @UI("/located-coded")
  public static class LocatedCoded {
    public String open = "";

    @ReadOnlyUnless(roles = "boss")
    public String parent = "";

    @ReadOnlyUnless(roles = "boss")
    public String fixed = "server";

    @ReadOnlyUnless(roles = "boss")
    public String memo = "";

    @Button
    public Message store() {
      return new Message("stored parent=" + parent + "; fixed=" + fixed + "; memo=" + memo + ".");
    }
  }

  static Stream<Arguments> addresses() {
    return Stream.of("files", "code")
        .flatMap(
            how ->
                StreamSupport.stream(TABLE.get("address").get("asks").spliterator(), false)
                    .map(route -> Arguments.of(how, route.asText())));
  }

  @ParameterizedTest(name = "{0} | {1}")
  @MethodSource("addresses")
  void theAddressDoesNotWriteWhatIsLocked(String how, String route) {
    var said = TABLE.get("address");
    var type = (how.equals("code") ? LocatedCoded.class : Located.class).getName();
    over(
        said.get(how),
        type,
        mateu -> {
          var none = JSON.createObjectNode();
          var page = ask(mateu, "staff", said.get("at").asText(), type, "", none, Map.of());
          assertTrue(page.toString().contains("fixed"), page.toString());
          for (var role : List.of("staff", "boss")) {
            var answer = ask(mateu, role, route, type, "store", said.get("state"), Map.of());
            var wanted = said.get(role.equals("staff") ? "stored" : "changed").asText();
            assertTrue(answer.toString().contains(wanted), role + ": " + answer);
          }
        });
  }
}
