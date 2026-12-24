package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * Saving a record that has objects with values the user may not see or change, by a role in their
 * class or by the file of the route that opens it: those stay as they are stored, whatever is sent,
 * and in a list each row keeps its own.
 */
class HeldObjectSaveSyncTest {

  private static final ObjectMapper JSON =
      new ObjectMapper()
          .registerModule(new com.fasterxml.jackson.datatype.jsr310.JavaTimeModule())
          .disable(com.fasterxml.jackson.databind.SerializationFeature.FAIL_ON_EMPTY_BEANS);

  /** {@code own} is only for boss, and {@code fixed} only boss changes. */
  public interface Part {
    String says();
  }

  public static class Filed implements Part {
    public String open;
    public String more;
    public String own = "own-new";
    public String fixed = "fixed-new";

    @Override
    public String says() {
      return String.join("/", String.valueOf(open), own, fixed);
    }
  }

  public static class Roled implements Part {
    public String open;
    public String more;

    @EyesOnly(roles = "boss")
    public String own = "own-new";

    @ReadOnlyUnless(roles = "boss")
    public String fixed = "fixed-new";

    @Override
    public String says() {
      return String.join("/", String.valueOf(open), own, fixed);
    }
  }

  public static class FiledId extends Filed {
    public String id;
  }

  public static class RoledId extends Roled {
    public String id;
  }

  public abstract static class Order implements Identifiable {
    public String id = "1";
    public String name = "one";

    @Override
    public String id() {
      return id;
    }

    abstract String says();

    abstract void fill(boolean nulls);
  }

  /** A map's values come back as maps, not as objects of their class. */
  private static String all(java.util.Collection<?> parts) {
    return parts.stream()
        .map(
            one ->
                one instanceof Map<?, ?> map
                    ? map.get("open") + "/" + map.get("own") + "/" + map.get("fixed")
                    : ((Part) one).says())
        .collect(Collectors.joining(" "));
  }

  public static class FiledBox {
    public String name;
    public Filed inner;
    public List<Filed> parts = new ArrayList<>();
  }

  public static class FiledOrder extends Order {
    @Override
    void fill(boolean nulls) {
      var inner = part(Filed::new, "i");
      if (nulls) {
        one.own = null;
        many.get(1).fixed = null;
        many.get(0).open = null;
        inner.own = null;
        return;
      }
      box.name = "box";
      box.inner = inner;
      box.parts.add(part(Filed::new, "p"));
      box.parts.add(part(Filed::new, "q"));
      for (var name : List.of("m", "n")) {
        var more = new FiledBox();
        more.name = name;
        more.inner = part(Filed::new, name);
        more.parts.add(part(Filed::new, name + "1"));
        boxes.add(more);
      }
      keyed.put("k2", part(Filed::new, "z"));
    }

    public Filed one = part(Filed::new, "a");
    public List<Filed> many =
        new ArrayList<>(List.of(part(Filed::new, "a"), part(Filed::new, "b")));
    public Map<String, Filed> keyed = new LinkedHashMap<>(Map.of("k", part(Filed::new, "a")));
    public FiledBox box = new FiledBox();
    public List<FiledBox> boxes = new ArrayList<>();
    public List<FiledId> ids =
        new ArrayList<>(List.of(withId(new FiledId(), "1"), withId(new FiledId(), "2")));

    @Override
    String says() {
      return String.join(" | ", one.says(), all(many), all(keyed.values()), all(ids));
    }
  }

  public static class RoledBox {
    public String name;
    public Roled inner;
    public List<Roled> parts = new ArrayList<>();
  }

  public static class RoledOrder extends Order {
    @Override
    void fill(boolean nulls) {
      var inner = part(Roled::new, "i");
      if (nulls) {
        one.own = null;
        many.get(1).fixed = null;
        many.get(0).open = null;
        inner.own = null;
        return;
      }
      box.name = "box";
      box.inner = inner;
      box.parts.add(part(Roled::new, "p"));
      box.parts.add(part(Roled::new, "q"));
      for (var name : List.of("m", "n")) {
        var more = new RoledBox();
        more.name = name;
        more.inner = part(Roled::new, name);
        more.parts.add(part(Roled::new, name + "1"));
        boxes.add(more);
      }
      keyed.put("k2", part(Roled::new, "z"));
    }

    public Roled one = part(Roled::new, "a");
    public List<Roled> many =
        new ArrayList<>(List.of(part(Roled::new, "a"), part(Roled::new, "b")));
    public Map<String, Roled> keyed = new LinkedHashMap<>(Map.of("k", part(Roled::new, "a")));
    public RoledBox box = new RoledBox();
    public List<RoledBox> boxes = new ArrayList<>();
    public List<RoledId> ids =
        new ArrayList<>(List.of(withId(new RoledId(), "1"), withId(new RoledId(), "2")));

    @Override
    String says() {
      return String.join(" | ", one.says(), all(many), all(keyed.values()), all(ids));
    }
  }

  private static <T extends Part> T part(Supplier<T> type, String name) {
    var part = type.get();
    if (part instanceof Filed filed) {
      filed.open = name;
      filed.more = "more-" + name;
      filed.own = "own-" + name;
      filed.fixed = "fixed-" + name;
    } else if (part instanceof Roled roled) {
      roled.open = name;
      roled.more = "more-" + name;
      roled.own = "own-" + name;
      roled.fixed = "fixed-" + name;
    }
    return part;
  }

  private static FiledId withId(FiledId part, String id) {
    part.id = id;
    return part(() -> part, id);
  }

  private static RoledId withId(RoledId part, String id) {
    part.id = id;
    return part(() -> part, id);
  }

  static Order stored;

  private static <T extends Order> CrudStore<T> one() {
    return new CrudStore<>() {
      @Override
      @SuppressWarnings("unchecked")
      public Optional<T> findById(String id) {
        return Optional.of((T) stored);
      }

      @Override
      public String save(T entity) {
        stored = entity;
        return entity.id;
      }

      @Override
      @SuppressWarnings("unchecked")
      public List<T> findAll() {
        return List.of((T) stored);
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  @UI("/filed")
  public static class FiledCrud extends AutoCrud<FiledOrder> {
    @Override
    public CrudStore<FiledOrder> store() {
      return one();
    }
  }

  @UI("/roled")
  public static class RoledCrud extends AutoCrud<RoledOrder> {
    @Override
    public CrudStore<RoledOrder> store() {
      return one();
    }
  }

  @TempDir Path dir;

  private String saved(String kind, String role, Map<String, Object> state) {
    io.mateu.core.application.runaction.PartialRegistry.instance().reset();
    io.mateu.core.infra.security.ClientLockedFields.reset();
    var page =
        """
        layout:
          type: VerticalLayout
          content:
            - {type: FormField, id: open, dataType: string}
            - {type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}
            - {type: FormField, id: fixed, dataType: string, readOnlyUnless: {roles: [boss]}}
        """;
    SpecsDir.write(
        dir,
        Map.of(
            "part.yaml", "viewModel: '" + Filed.class.getName() + "'\n" + page,
            "part-id.yaml", "viewModel: '" + FiledId.class.getName() + "'\n" + page));
    stored = kind.equals("filed") ? new FiledOrder() : new RoledOrder();
    before.accept(stored);
    var posted = new HashMap<String, Object>(Map.of("id", "1", "name", "changed"));
    posted.putAll(state);
    return SpecsDir.over(
        dir,
        cl -> {
          try (var mateu = TestMateu.withUis(FiledCrud.class, RoledCrud.class)) {
            if (opened) {
              was = JSON.writeValueAsString(stored);
              posted.clear();
              posted.putAll(state(ask(mateu, kind, role, "", Map.of())));
              assertTrue(posted.containsKey("many"), "the form's state: " + posted.keySet());
              if ("staff".equals(role)) {
                assertTrue(!posted.toString().contains("own-"), "not theirs: " + posted);
              }
              if (then != null) {
                then.accept(posted);
              }
              if (gridAction != null) {
                posted.put(
                    gridOf + "_selected_items", List.of(((List<?>) posted.get(gridOf)).get(0)));
                posted.putAll(state(ask(mateu, kind, role, gridOf + gridAction, posted)));
                posted.remove(gridOf + "_selected_items");
              }
              posted.put("name", "changed");
            }
            var answer = ask(mateu, kind, role, "save", posted).toString();
            if (!"changed".equals(stored.name)) {
              refusal = answer;
              return "not saved: " + answer;
            }
            if (opened) {
              stored.name = "one";
            }
            return stored.says();
          } catch (io.mateu.uidl.UserFacingException e) {
            refusal = e.getMessage();
            return "refused: " + refusal;
          } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new java.io.UncheckedIOException(e);
          }
        });
  }

  private static JsonNode ask(
      TestMateu mateu, String kind, String role, String action, Map<String, Object> state) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route("/" + kind + "/1/edit")
                .consumedRoute("/" + kind)
                .serverSideType(
                    (kind.equals("filed") ? FiledCrud.class : RoledCrud.class).getName())
                .actionId(action)
                .initiatorComponentId("c1_app")
                .componentState(new HashMap<>(state))
                .parameters(Map.of())
                .build(),
            TestIdentities.headersWithRoles(role)));
  }

  /** What an answer says of the record's form. */
  @SuppressWarnings("unchecked")
  private static Map<String, Object> state(JsonNode answer) {
    var out = new HashMap<String, Object>();
    for (var key : List.of("initialData", "state")) {
      for (var one : answer.findValues(key)) {
        if (one.isObject() && one.has("many")) {
          out.putAll(JSON.convertValue(one, Map.class));
        }
      }
    }
    return out;
  }

  private static final String KEPT =
      "a/own-a/fixed-a | a/own-a/fixed-a b/own-b/fixed-b | a/own-a/fixed-a"
          + " | 1/own-1/fixed-1 2/own-2/fixed-2";

  private static Map<String, Object> row(String... entries) {
    var out = new HashMap<String, Object>();
    for (int i = 0; i < entries.length; i += 2) {
      out.put(entries[i], entries[i + 1]);
    }
    return out;
  }

  private static String of(int position, String said) {
    assertTrue(said.contains(" | "), said);
    return said.split(" \\| ")[position];
  }

  @ParameterizedTest
  @ValueSource(strings = {"filed", "roled"})
  void whatIsSentOfThemIsNotSaved(String kind) {
    for (var forged :
        List.of(
            row("open", "a", "own", "forged", "fixed", "forged"), row("open", "a", "own", null))) {
      var a = new HashMap<>(forged);
      a.put("_rowNumber", 0);
      var b = new HashMap<>(forged);
      b.put("_rowNumber", 1);
      b.put("open", "b");
      var first = new HashMap<>(forged);
      first.put("id", "1");
      first.put("open", "1");
      var second = new HashMap<>(forged);
      second.put("id", "2");
      second.put("open", "2");
      assertEquals(
          KEPT,
          saved(
              kind,
              "staff",
              Map.of(
                  "one",
                  forged,
                  "many",
                  List.of(a, b),
                  "keyed",
                  Map.of("k", forged),
                  "ids",
                  List.of(first, second))),
          kind + " " + forged);
    }
    assertEquals(KEPT, saved(kind, "staff", Map.of()), kind + ", nothing sent");
    assertEquals(
        KEPT,
        saved(kind, "staff", Map.of("one-own", "forged", "one-fixed", "forged")),
        kind + ", flattened");
  }

  @ParameterizedTest
  @ValueSource(strings = {"filed", "roled"})
  void whoHasTheRoleSavesThem(String kind) {
    var sent = row("open", "x", "own", "y", "fixed", "z");
    var first = new HashMap<>(sent);
    first.put("id", "1");
    assertEquals(
        "x/y/z | x/y/z | x/y/z | x/y/z",
        saved(
            kind,
            "boss",
            Map.of(
                "one",
                sent,
                "many",
                List.of(sent),
                "keyed",
                Map.of("k", sent),
                "ids",
                List.of(first))));
  }

  static java.util.stream.Stream<org.junit.jupiter.params.provider.Arguments> rows()
      throws Exception {
    var root = Path.of("").toAbsolutePath();
    while (!java.nio.file.Files.isDirectory(root.resolve("conformance/who-sees-what"))) {
      root = root.getParent();
    }
    var rows =
        JSON.readTree(root.resolve("conformance/who-sees-what/places.json").toFile()).get("rows");
    return java.util.stream.StreamSupport.stream(rows.get("cases").spliterator(), false)
        .flatMap(
            one ->
                java.util.stream.Stream.of("filed", "roled")
                    .map(
                        kind ->
                            org.junit.jupiter.params.provider.Arguments.of(
                                kind,
                                one.get("case").asText(),
                                one,
                                rows.get(
                                    !one.has("twins")
                                        ? "stored"
                                        : one.get("twins").isTextual()
                                            ? one.get("twins").asText()
                                            : "twins"),
                                rows.get("message").asText())));
  }

  @ParameterizedTest(name = "{0}: {1}")
  @org.junit.jupiter.params.provider.MethodSource("rows")
  void eachRowKeepsItsOwn(String kind, String name, JsonNode one, JsonNode stored, String message) {
    before =
        order -> {
          if (order instanceof FiledOrder filed) {
            filed.many = list(stored, Filed.class);
          } else if (order instanceof RoledOrder roled) {
            roled.many = list(stored, Roled.class);
          }
        };
    var posted = Map.<String, Object>of("many", JSON.convertValue(one.get("posted"), List.class));
    if (one.has("refused")) {
      refusal = "";
      saved(kind, "staff", posted);
      assertTrue(refusal.contains(message), "refused: " + refusal);
      assertTrue(!refusal.contains("own-") && !refusal.contains("fixed-"), refusal);
    } else {
      var expected = new ArrayList<String>();
      one.get("saved").forEach(row -> expected.add(row.asText()));
      assertEquals(String.join(" ", expected), of(1, saved(kind, "staff", posted)));
    }
    var sent = new ArrayList<String>();
    one.get("posted")
        .forEach(
            row ->
                sent.add(
                    row.get("open").asText()
                        + "/"
                        + row.path("own").asText("own-new")
                        + "/"
                        + row.path("fixed").asText("fixed-new")));
    assertEquals(String.join(" ", sent), of(1, saved(kind, "boss", posted)), "boss");
  }

  private static <T> List<T> list(JsonNode rows, Class<T> type) {
    var out = new ArrayList<T>();
    rows.forEach(row -> out.add(JSON.convertValue(row, type)));
    return out;
  }

  @ParameterizedTest
  @ValueSource(strings = {"filed", "roled"})
  void aRowIsToldByItsId(String kind) {
    var one = row("id", "1", "open", "2");
    var two = row("id", "2", "open", "x");
    assertEquals(
        "x/own-2/fixed-2 2/own-1/fixed-1",
        of(3, saved(kind, "staff", Map.of("ids", List.of(two, one)))));
    assertEquals(
        "2/own-1/fixed-1 2/own-new/fixed-new",
        of(3, saved(kind, "staff", Map.of("ids", List.of(one, one)))),
        "an id twice is a new one");
    assertEquals(
        "c/own-new/fixed-new",
        of(3, saved(kind, "staff", Map.of("ids", List.of(row("id", "9", "open", "c"))))),
        "an id of none");
  }

  /** Opened by who has no role, and what it answered saved as it came. */
  @ParameterizedTest
  @ValueSource(strings = {"filed", "roled"})
  @SuppressWarnings("unchecked")
  void whatIsSavedUntouchedIsWhatThereWas(String kind) throws Exception {
    for (var nulls : new boolean[] {false, true}) {
      before = order -> order.fill(nulls);
      for (var role : List.of("staff", "boss")) {
        for (var one : new boolean[] {false, true}) {
          opened = true;
          then =
              one
                  ? state -> ((List<Map<String, Object>>) state.get("many")).get(1).put("more", "z")
                  : null;
          var is = saved(kind, role, Map.of());
          assertEquals(
              one ? was.replaceFirst("more-b", "z") : was,
              JSON.writeValueAsString(stored),
              role + ", nulls: " + nulls + ", one changed: " + one + " " + is);
        }
      }
    }
  }

  /** With the buttons of the grid itself, and then saved. */
  @ParameterizedTest
  @ValueSource(strings = {"filed", "roled"})
  void aRowMovedOrRemovedInTheGridKeepsItsOwn(String kind) {
    opened = true;
    var expected =
        Map.of(
            "many_remove", "b/own-b/fixed-b",
            "many_move-down", "b/own-b/fixed-b a/own-a/fixed-a",
            "ids_remove", "2/own-2/fixed-2",
            "ids_move-down", "2/own-2/fixed-2 1/own-1/fixed-1");
    expected.forEach(
        (action, is) -> {
          gridOf = action.substring(0, action.indexOf('_'));
          gridAction = action.substring(action.indexOf('_'));
          for (var role : List.of("staff", "boss")) {
            assertEquals(
                is,
                of(gridOf.equals("many") ? 1 : 3, saved(kind, role, Map.of())),
                action + ", " + role);
          }
        });
  }

  /** An action that draws the page again says no number: who draws them numbers them again. */
  @UI("/redrawn")
  public static class Redrawn {
    public List<Roled> many =
        new ArrayList<>(List.of(part(Roled::new, "a"), part(Roled::new, "b")));

    @io.mateu.uidl.annotations.Button
    public Object again() {
      return this;
    }
  }

  @org.junit.jupiter.api.Test
  void aRowDrawnAgainHasNotTheNumberItHad() {
    try (var mateu = TestMateu.withUis(Redrawn.class)) {
      var left = row("open", "b", "more", "more-b");
      left.put("_rowNumber", 1);
      var answer =
          JSON.valueToTree(
              mateu.run(
                  RunActionRqDto.builder()
                      .route("/redrawn")
                      .consumedRoute("/redrawn")
                      .serverSideType(Redrawn.class.getName())
                      .actionId("again")
                      .initiatorComponentId("x")
                      .componentState(Map.of("many", List.of(left)))
                      .parameters(Map.of())
                      .build(),
                  TestIdentities.headersWithRoles("staff")));
      var numbers = new ArrayList<String>();
      for (var many : answer.findValues("many")) {
        for (var one : many) {
          numbers.add(one.path("open").asText() + one.path("_rowNumber"));
        }
      }
      assertEquals(List.of("b"), numbers.stream().distinct().toList(), answer.toString());
    }
  }

  static String asked;

  /** A list of a page, whose own file does not let the user change what it is about. */
  public static class About implements io.mateu.uidl.interfaces.Listing<RowOfAbout> {
    public String fixed;

    @Override
    public io.mateu.uidl.data.ListingData<RowOfAbout> search(
        io.mateu.uidl.data.SearchRequest request,
        io.mateu.uidl.interfaces.HttpRequest httpRequest) {
      asked = String.valueOf(fixed);
      return io.mateu.uidl.data.ListingData.from(List.of(new RowOfAbout("1")));
    }
  }

  public record RowOfAbout(String id) {}

  @UI("/holds-about")
  public static class HoldsAbout {
    public String name = "PARENT";

    @io.mateu.uidl.annotations.Subresource(context = "fixed=name")
    public About list;
  }

  @ParameterizedTest
  @ValueSource(strings = {"readOnlyUnless", "eyesOnly"})
  void aListKeepsWhatItsPageSaidOfIt(String key) {
    SpecsDir.write(
        dir,
        Map.of(
            "about.yaml",
            "viewModel: '"
                + About.class.getName()
                + "'\nlayout:\n  type: VerticalLayout\n  content:\n    - {type: FormField, id:"
                + " fixed, dataType: string, "
                + key
                + ": {roles: [boss]}}\n"));
    SpecsDir.over(
        dir,
        cl -> {
          try (var mateu = TestMateu.withUis(HoldsAbout.class)) {
            for (var role : List.of("boss", "staff")) {
              var page = JSON.valueToTree(open(mateu, role));
              JsonNode list = null;
              for (var one : page.findParents("serverSideType")) {
                if (one.path("serverSideType").asText().equals(About.class.getName())
                    && one.path("initialData").isObject()) {
                  list = one;
                }
              }
              assertTrue(list != null && list.get("initialData").has("_seal"), role + ": " + list);
              asked = null;
              var answer =
                  mateu.run(
                      RunActionRqDto.builder()
                          .route(list.path("route").asText())
                          .consumedRoute(list.path("route").asText())
                          .serverSideType(About.class.getName())
                          .actionId("search")
                          .initiatorComponentId("x")
                          .componentState(JSON.convertValue(list.get("initialData"), Map.class))
                          .parameters(Map.of("page", 0, "size", 10))
                          .build(),
                      TestIdentities.headersWithRoles(role));
              assertEquals("PARENT", asked, role + ": " + JSON.valueToTree(answer));
            }
            return null;
          }
        });
  }

  private static Object open(TestMateu mateu, String role) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/holds-about")
            .consumedRoute("_empty")
            .actionId("")
            .initiatorComponentId("x")
            .componentState(Map.of())
            .parameters(Map.of())
            .build(),
        TestIdentities.headersWithRoles(role));
  }

  private String was;
  private boolean opened;
  private java.util.function.Consumer<Map<String, Object>> then;
  private String gridOf;
  private String gridAction;
  private String refusal;
  private java.util.function.Consumer<Order> before = order -> {};
}
