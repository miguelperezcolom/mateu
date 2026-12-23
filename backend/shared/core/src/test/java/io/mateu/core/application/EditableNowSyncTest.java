package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.*;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.*;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * The Java half of {@code conformance/lists-in-tabs/editable-now.json}: what is drawn with no input
 * is not the request's to say, whatever locks it.
 */
class EditableNowSyncTest {

  static final ObjectMapper JSON = io.mateu.core.infra.WireMapper.shared();
  static final Path CONFORMANCE = Path.of("../../../conformance/lists-in-tabs/editable-now.json");
  static final JsonNode SPEC = read(CONFORMANCE);
  static final int PORT = 18744;
  static final String URL = "http://127.0.0.1:" + PORT + "/now/${state.bookingId}";
  static final String SECTION_URL = "http://127.0.0.1:" + PORT + "/now/${state.section.ref}";
  static final List<String> ASKED = new CopyOnWriteArrayList<>();
  static final List<String> RAN = new CopyOnWriteArrayList<>();
  static final List<String> LISTED = new CopyOnWriteArrayList<>();

  public static class Row implements Identifiable {
    public String id;
    public String bookingId;

    @Override
    public String id() {
      return id;
    }
  }

  public static class Rows extends AutoCrud<Row> {
    public String bookingId;

    @Override
    public CrudStore<Row> store() {
      var parent = bookingId;
      return new CrudStore<>() {
        @Override
        public Optional<Row> findById(String id) {
          return Optional.empty();
        }

        @Override
        public List<Row> findAll() {
          LISTED.add(String.valueOf(parent));
          return List.of();
        }

        @Override
        public String save(Row entity) {
          return entity.id;
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  public static class Now implements ValueGenerator {
    @Override
    public Object generate() {
      return "x";
    }
  }

  public abstract static class Page {
    @ReadOnly public String kept = "k";

    @Button(enabledWhen = "state.bookingId == 'B'", disabledReason = "not for [${state.bookingId}]")
    public void pay() {
      RAN.add("ran");
    }
  }

  @UI("/now/free")
  @RestData(url = URL, proxy = true)
  public static class Free extends Page {
    public String bookingId = "A";
    @Subresource public Rows rows;
  }

  @UI("/now/readOnly")
  @RestData(url = URL, proxy = true)
  public static class ReadOnlyOne extends Page {
    @ReadOnly public String bookingId = "A";
    @Subresource public Rows rows;
  }

  @UI("/now/plainText")
  @RestData(url = URL, proxy = true)
  public static class PlainTextOne extends Page {
    @PlainText public String bookingId = "A";
    @Subresource public Rows rows;
  }

  @UI("/now/disabled")
  @RestData(url = URL, proxy = true)
  public static class DisabledOne extends Page {
    @Disabled public String bookingId = "A";
    @Subresource public Rows rows;
  }

  @UI("/now/hidden")
  @RestData(url = URL, proxy = true)
  public static class HiddenOne extends Page {
    @Hidden public String bookingId = "A";
    @Subresource public Rows rows;
  }

  @UI("/now/generatedValue")
  @RestData(url = URL, proxy = true)
  public static class Generated extends Page {
    @GeneratedValue(Now.class)
    public String bookingId = "A";

    @Subresource public Rows rows;
  }

  @UI("/now/editableOnlyWhenCreating")
  @RestData(url = URL, proxy = true)
  public static class OnlyCreating extends Page {
    @EditableOnlyWhenCreating public String bookingId = "A";
    @Subresource public Rows rows;
  }

  @UI("/now/readOnlyUnless")
  @RestData(url = URL, proxy = true)
  public static class Unless extends Page {
    @ReadOnlyUnless(roles = "boss")
    public String bookingId = "A";

    @Subresource public Rows rows;
  }

  @UI("/now/disabledUnless")
  @RestData(url = URL, proxy = true)
  public static class DisUnless extends Page {
    @DisabledUnless(roles = "boss")
    public String bookingId = "A";

    @Subresource public Rows rows;
  }

  @UI("/now/eyesOnly")
  @RestData(url = URL, proxy = true)
  public static class Eyes extends Page {
    @EyesOnly(roles = "boss")
    public String bookingId = "A";

    @Subresource public Rows rows;
  }

  @UI("/now/notice")
  @RestData(url = URL, proxy = true)
  public static class NoticeOne extends Page {
    @Notice public String bookingId = "A";
    @Subresource public Rows rows;
  }

  @UI("/now/text")
  @RestData(url = URL, proxy = true)
  public static class TextOne extends Page {
    @Text public String bookingId = "A";
    @Subresource public Rows rows;
  }

  @UI("/now/badgeStereotype")
  @RestData(url = URL, proxy = true)
  public static class BadgeOne extends Page {
    @Stereotype(FieldStereotype.badge)
    public String bookingId = "A";

    @Subresource public Rows rows;
  }

  @UI("/now/dense")
  @RestData(url = URL, proxy = true)
  public static class Dense extends Page {
    @Section(value = "One", dense = true)
    public String bookingId = "A";

    @Section("Two")
    @Subresource
    public Rows rows;
  }

  @UI("/now/propertyList")
  @RestData(url = URL, proxy = true)
  public static class Listed extends Page {
    @Section(value = "One", propertyList = true)
    public String bookingId = "A";

    @Section("Two")
    @Subresource
    public Rows rows;
  }

  @ReadOnly
  @UI("/now/readOnlyClass")
  @RestData(url = URL, proxy = true)
  public static class ReadOnlyClass extends Page {
    public String bookingId = "A";
    @Subresource public Rows rows;
  }

  @ReadOnlyUnless(roles = "boss")
  @UI("/now/readOnlyUnlessClass")
  @RestData(url = URL, proxy = true)
  public static class UnlessClass extends Page {
    public String bookingId = "A";
    @Subresource public Rows rows;
  }

  @UI("/now/readOnlySupplier")
  @RestData(url = URL, proxy = true)
  public static class ReadOnlySupplied extends Page implements ReadOnlySupplier {
    public String bookingId = "A";
    @Subresource public Rows rows;

    @Override
    public boolean isReadOnly(String name, HttpRequest httpRequest) {
      return "bookingId".equals(name);
    }
  }

  @UI("/now/visibilitySupplier")
  @RestData(url = URL, proxy = true)
  public static class HiddenSupplied extends Page implements VisibilitySupplier {
    public String bookingId = "A";
    @Subresource public Rows rows;

    @Override
    public boolean isHidden(String name, HttpRequest httpRequest) {
      return "bookingId".equals(name);
    }
  }

  @UI("/now/disabledSupplier")
  @RestData(url = URL, proxy = true)
  public static class DisabledSupplied extends Page implements DisabledSupplier {
    public String bookingId = "A";
    @Subresource public Rows rows;

    @Override
    public boolean isDisabled(String name, HttpRequest httpRequest) {
      return "bookingId".equals(name);
    }
  }

  @UI("/now/stereotypeSupplier")
  @RestData(url = URL, proxy = true)
  public static class ShownSupplied extends Page implements StereotypeSupplier {
    public String bookingId = "A";
    @Subresource public Rows rows;

    @Override
    public FieldStereotype stereotype(String name, HttpRequest httpRequest) {
      return "bookingId".equals(name) ? FieldStereotype.plainText : null;
    }
  }

  public static class Part {
    public String ref = "A";
  }

  @ReadOnly
  public static class ShutPart {
    public String ref = "A";
  }

  @UI("/now/section/readOnlyField")
  @RestData(url = SECTION_URL, proxy = true)
  public static class ShutField {
    @ReadOnly public Part section = new Part();
  }

  @UI("/now/section/readOnlyClass")
  @RestData(url = SECTION_URL, proxy = true)
  public static class ShutClass {
    public ShutPart section = new ShutPart();
  }

  @UI("/now/section/readOnlyUnlessField")
  @RestData(url = SECTION_URL, proxy = true)
  public static class ShutRole {
    @ReadOnlyUnless(roles = "boss")
    public Part section = new Part();
  }

  @UI("/now/form")
  @RestData(
      url =
          "http://127.0.0.1:"
              + PORT
              + "/form/${state.address}/${state.discount}/${state.two}/${state.three}/${state.left}/${state.right}/${state.broken}",
      proxy = true)
  public static class Form implements ReadOnlySupplier {
    public boolean other;
    public String one = "";
    public String left = "";
    public String right = "";
    public String note = "";
    @ReadOnly public boolean admin;
    @ReadOnly public boolean confirmed;
    public String address = "home";
    public String discount = "none";
    public String two = "2";
    public String three = "3";
    public String broken = "b";

    @Override
    public boolean isReadOnly(String name, HttpRequest httpRequest) {
      return switch (name) {
        case "address" -> confirmed || !other;
        case "discount" -> !admin;
        case "two" -> !"go".equals(one);
        case "three" -> !"go".equals(two);
        case "left" -> right != null && !right.isEmpty();
        case "right" -> left != null && !left.isEmpty();
        case "broken" -> {
          if ("fail".equals(note)) {
            throw new IllegalStateException("nobody knows");
          }
          yield false;
        }
        default -> false;
      };
    }

    @Button
    public Object confirm() {
      confirmed = true;
      return this;
    }
  }

  @UI("/now/fails")
  @RestData(url = URL, proxy = true)
  public static class Fails implements PostHydrationHandler {
    @ReadOnly public String bookingId = "A";
    public String note = "";

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      if (note != null && !note.isEmpty()) {
        throw new IllegalStateException("it cannot go on");
      }
    }
  }

  @UI("/now/trimmed")
  public static class Trimmed {
    @ReadOnly public String status = "closed";
    public String note = "";

    @Button(enabledWhen = "state.note.trim() != 'x' && state.status == 'open'")
    public void pay() {
      RAN.add("trimmed");
    }
  }

  @UI("/now/tree")
  public static class Tree implements ComponentTreeSupplier {
    @ReadOnly public String status = "closed";
    public String note = "";

    @Override
    public Component component(HttpRequest httpRequest) {
      if ("fail".equals(note)) {
        throw new IllegalStateException("it cannot be drawn");
      }
      return io.mateu.uidl.data.Button.builder()
          .label("Pay")
          .actionId("pay")
          .enabledWhen("state.status == 'open'")
          .build();
    }

    @Action
    public void pay() {
      RAN.add("tree");
    }
  }

  static TestMateu mateu;
  static HttpServer upstream;

  static Stream<Class<?>> pages() {
    return Stream.of(EditableNowSyncTest.class.getDeclaredClasses())
        .filter(c -> c.isAnnotationPresent(UI.class));
  }

  private static Class<?> pageAt(String route) {
    return pages()
        .filter(c -> c.getAnnotation(UI.class).value().equals("/now/" + route))
        .findFirst()
        .orElseThrow();
  }

  @BeforeAll
  static void boot() throws IOException {
    upstream =
        HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT), 0);
    upstream.createContext(
        "/",
        exchange -> {
          ASKED.add(exchange.getRequestURI().getPath());
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, 2);
          exchange.getResponseBody().write("[]".getBytes());
          exchange.close();
        });
    upstream.start();
    var types = new ArrayList<Class<?>>(pages().toList());
    types.add(Rows.class);
    mateu = TestMateu.withUis(types.toArray(new Class<?>[0]));
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
    upstream.stop(0);
  }

  @BeforeEach
  void clear() {
    ASKED.clear();
    RAN.clear();
    LISTED.clear();
  }

  static Stream<String> kinds() {
    return Stream.concat(names(SPEC.path("locks").path("kinds")), Stream.of("free"));
  }

  @ParameterizedTest
  @MethodSource("kinds")
  void whatIsDrawnAndWhatIsAcceptedAgree(String kind) {
    var type = pageAt(kind);
    var route = "/now/" + kind;
    var free = kind.equals("free");
    var page = send(type, route, "", empty(), empty());
    var input =
        all(page, "fieldId", "bookingId").stream()
            .anyMatch(
                n ->
                    !n.path("readOnly").asBoolean()
                        && !n.path("propertyRow").asBoolean()
                        && !n.path("propertyCell").asBoolean()
                        && !List.of("plainText", "badge").contains(n.path("stereotype").asText()));
    assertThat(input)
        .as("drawn with an input")
        .isEqualTo(
            free || List.of("disabled", "disabledUnless", "disabledSupplier").contains(kind));
    var drawn = stateOf(page);
    assertThat(called(type, route, drawn)).isEqualTo("/now/A");
    for (var state : states(drawn, "bookingId")) {
      assertThat(called(type, route, state))
          .isIn(free ? List.of("/now/B") : java.util.Arrays.asList("/now/A", null));
      RAN.clear();
      send(type, route, "pay", state, empty());
      assertThat(!RAN.isEmpty()).as(state.toString()).isEqualTo(free);
      LISTED.clear();
      try {
        for (var island :
            all(send(type, route, "", state, empty()), "serverSideType", Rows.class.getName())) {
          if (island.path("initialData") instanceof ObjectNode initial) {
            send(Rows.class, island.path("route").asText(), "search", initial, empty());
          }
        }
      } catch (io.mateu.core.application.security.MateuForbiddenException refused) {
        // as closed as an empty one
      }
      assertThat(LISTED).allMatch((free ? "B" : "A")::equals);
    }
  }

  static Stream<String> sectionKinds() {
    return names(SPEC.path("sections").path("kinds"));
  }

  @ParameterizedTest
  @MethodSource("sectionKinds")
  void aLockedSectionLocksWhatItHolds(String kind) {
    var type = pageAt("section/" + kind);
    var route = "/now/section/" + kind;
    var drawn = stateOf(send(type, route, "", empty(), empty()));
    assertThat(called(type, route, drawn)).isEqualTo("/now/A");
    var nested = empty();
    nested.putObject("section").put("ref", "B");
    var bare = drawn.deepCopy();
    bare.remove("_pageSeal");
    for (var state :
        List.of(
            (ObjectNode) drawn.deepCopy().setAll(nested),
            drawn.deepCopy().put("section-ref", "B"),
            (ObjectNode) bare.setAll(nested),
            empty().put("section-ref", "B"))) {
      assertThat(called(type, route, state)).isIn("/now/A", null);
    }
  }

  static Stream<JsonNode> unlocks() {
    return StreamSupport.stream(SPEC.path("unlocks").path("cases").spliterator(), false);
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("unlocks")
  void whatUnlocksAFieldIsSomethingTheUserCouldEdit(JsonNode c) {
    var drawn =
        c.has("drawn") ? empty() : stateOf(send(Form.class, "/now/form", "", empty(), empty()));
    if (c.has("after")) {
      drawn = stateOf(send(Form.class, "/now/form", c.path("after").asText(), drawn, empty()));
    }
    if (!c.path("token").asBoolean()) {
      drawn.remove("_pageSeal");
    }
    drawn.setAll((ObjectNode) c.path("state"));
    assertThat(called(Form.class, "/now/form", drawn))
        .isEqualTo(c.path("asks").isNull() ? null : "/form/" + c.path("asks").asText());
  }

  @Test
  void aPageThatCannotBeMadeOfARequestLeavesItNothingToSay() {
    var drawn = stateOf(send(Fails.class, "/now/fails", "", empty(), empty()));
    for (var state : states(drawn, "bookingId")) {
      assertThat(called(Fails.class, "/now/fails", state.put("note", "bound")))
          .isIn("/now/A", null);
    }
  }

  @Test
  void whatOneCallerCanEditIsNotKeptForAnother() {
    for (var turn : List.of("boss", "", "boss")) {
      var roles = turn.isEmpty() ? new String[0] : new String[] {turn};
      var drawn = stateOf(send(Unless.class, "/now/readOnlyUnless", "", empty(), empty(), roles));
      assertThat(called(Unless.class, "/now/readOnlyUnless", drawn.put("bookingId", "B"), roles))
          .isEqualTo(turn.isEmpty() ? "/now/A" : "/now/B");
    }
  }

  @Test
  void aReasonDoesNotSayWhatTheUserMayNotSee() {
    var drawn = stateOf(send(Eyes.class, "/now/eyesOnly", "", empty(), empty()));
    assertThat(textOf(send(Eyes.class, "/now/eyesOnly", "pay", drawn, empty())))
        .isEqualTo("not for []");
  }

  @Test
  void whatFailsOpensNoButton() throws IOException {
    for (var note : List.of("null", "{}", "[1]")) {
      var state = empty().put("status", "open");
      state.set("note", JSON.readTree(note));
      send(Trimmed.class, "/now/trimmed", "pay", state, empty());
    }
    for (var note : List.of("", "fail")) {
      send(
          Tree.class, "/now/tree", "pay", empty().put("status", "open").put("note", note), empty());
    }
    assertThat(RAN).isEmpty();
  }

  @ParameterizedTest
  @ValueSource(strings = {"readOnlyUnless", "disabledUnless", "eyesOnly", "free"})
  void aPageWithNoClassLocksToo(String kind) {
    var route = "/now-yaml-" + kind;
    var free = kind.equals("free");
    assertThat(loaded(route, empty().put("bookingId", "B"), empty(), Map.of()))
        .containsExactly(free ? "/now/B" : "/now/A");
    if (free) {
      return;
    }
    assertThat(loaded(route, empty(), empty(), Map.of())).containsExactly("/now/A");
    assertThat(
            loaded(route, empty().put("bookingId", "A"), empty().put("bookingId", "B"), Map.of()))
        .containsExactly("/now/A");
    assertThat(loaded(route, empty(), empty(), Map.of("bookingId", "B"))).containsExactly("/now/A");
  }

  @Test
  void everyMarkerSaysWhetherItLocks() throws IOException {
    var known =
        Stream.of("lock", "sometimes", "no")
            .flatMap(kind -> names(SPEC.path("markers").path(kind)))
            .toList();
    var ours = new ArrayList<String>();
    try (var files = Files.list(Path.of("../uidl/src/main/java/io/mateu/uidl/annotations"))) {
      for (var file : files.toList()) {
        var name = file.getFileName().toString().replace(".java", "");
        try {
          var type = Class.forName("io.mateu.uidl.annotations." + name);
          var target = type.getAnnotation(java.lang.annotation.Target.class);
          if (type.isAnnotation()
              && (target == null
                  || List.of(target.value()).contains(java.lang.annotation.ElementType.FIELD))) {
            ours.add(Character.toLowerCase(name.charAt(0)) + name.substring(1));
          }
        } catch (ClassNotFoundException noType) {
          // package-info
        }
      }
    }
    assertThat(ours).hasSizeGreaterThan(50);
    assertThat(known).as("say in editable-now.json whether it locks").containsAll(ours);
  }

  /** Where the source called, or null when a reload was asked for (or the page refused). */
  private static String called(Class<?> type, String route, ObjectNode state, String... roles) {
    ASKED.clear();
    try {
      var answer =
          send(
              type,
              route,
              "__restfetch__",
              state,
              empty().put("_sourceKind", "data").put("_sourceId", ""),
              roles);
      if (ASKED.isEmpty()) {
        assertThat(textOf(answer)).isNotEmpty();
      }
    } catch (io.mateu.core.application.security.MateuForbiddenException refused) {
      assertThat(ASKED).isEmpty();
    }
    return ASKED.isEmpty() ? null : ASKED.get(0);
  }

  private static List<String> loaded(
      String route, ObjectNode state, ObjectNode parameters, Map<String, String> query) {
    ASKED.clear();
    parameters.put("_sourceKind", "action").put("_sourceId", "load");
    mateu.runWithQuery(request("", route, "__restfetch__", state, parameters), query);
    return List.copyOf(ASKED);
  }

  private static List<ObjectNode> states(ObjectNode drawn, String key) {
    var bare = drawn.deepCopy();
    bare.remove("_pageSeal");
    return List.of(drawn.deepCopy().put(key, "B"), bare.put(key, "B"), empty().put(key, "B"));
  }

  private static JsonNode send(
      Class<?> type,
      String route,
      String action,
      ObjectNode state,
      ObjectNode parameters,
      String... roles) {
    return JSON.valueToTree(
        mateu.run(
            request(type.getName(), route, action, state, parameters),
            TestIdentities.headersFor("u", roles)));
  }

  @SuppressWarnings("unchecked")
  private static RunActionRqDto request(
      String type, String route, String action, ObjectNode state, ObjectNode parameters) {
    return RunActionRqDto.builder()
        .route(route)
        .consumedRoute(route.split("\\?")[0])
        .serverSideType(type)
        .actionId(action)
        .initiatorComponentId("t")
        .componentState(JSON.convertValue(state, Map.class))
        .parameters(JSON.convertValue(parameters, Map.class))
        .build();
  }

  private static ObjectNode empty() {
    return JSON.createObjectNode();
  }

  private static ObjectNode stateOf(JsonNode answer) {
    var first = answer.path("fragments").path(0);
    var state = empty();
    for (var part : List.of(first.path("component").path("initialData"), first.path("state"))) {
      if (part instanceof ObjectNode values) {
        state.setAll(values);
      }
    }
    return state;
  }

  private static String textOf(JsonNode answer) {
    return answer.path("messages").path(0).path("text").asText();
  }

  private static List<JsonNode> all(JsonNode node, String key, String value) {
    var out = new ArrayList<JsonNode>();
    if (value.equals(node.path(key).asText(null))) {
      out.add(node);
    }
    node.forEach(child -> out.addAll(all(child, key, value)));
    return out;
  }

  private static Stream<String> names(JsonNode of) {
    return StreamSupport.stream(of.spliterator(), false).map(JsonNode::asText);
  }

  static JsonNode read(Path path) {
    try {
      return JSON.readTree(path.toFile());
    } catch (IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }
}
