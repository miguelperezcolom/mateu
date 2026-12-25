package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.data.Message;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * conformance/who-sees-what/places.json: every place of a YAML definition where a key says who
 * sees, changes or runs something. .NET, Python and TypeScript run the same table.
 */
class WhoSeesWhatSyncTest {

  public static class PlacesPage {
    public String open = "OPENVAL";
    public String own = "HUSH-own";
    public String fixed = "server";

    @Button
    public Message act() {
      return new Message("HUSH-acted");
    }

    @Button
    public Message tell() {
      return new Message("fixed=" + fixed);
    }
  }

  private static final ObjectMapper JSON =
      new ObjectMapper()
          .registerModule(new JavaTimeModule())
          .disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);

  @TempDir Path dir;

  private static JsonNode table() throws Exception {
    var root = Path.of("").toAbsolutePath();
    while (!Files.isDirectory(root.resolve("conformance/who-sees-what"))) {
      root = root.getParent();
    }
    return JSON.readTree(root.resolve("conformance/who-sees-what/places.json").toFile());
  }

  static Stream<Arguments> cases() throws Exception {
    var table = table();
    return StreamSupport.stream(table.get("places").spliterator(), false)
        .flatMap(
            p ->
                StreamSupport.stream(
                        table.get("keys").get(p.get("keys").asText()).spliterator(), false)
                    .map(key -> Arguments.of(p.get("place").asText(), key.asText(), p)));
  }

  @ParameterizedTest(name = "{0} | {1}")
  @MethodSource("cases")
  void theKeyCountsThere(String place, String key, JsonNode p) {
    var files = new HashMap<String, String>();
    p.get("files")
        .fields()
        .forEachRemaining(
            f ->
                files.put(
                    f.getKey(),
                    f.getValue()
                        .asText()
                        .replace("<key>", key)
                        .replace("{page}", PlacesPage.class.getName())));
    io.mateu.core.application.runaction.PartialRegistry.instance().reset();
    io.mateu.core.infra.security.ClientLockedFields.reset();
    SpecsDir.write(dir, files);
    var seen =
        SpecsDir.over(
            dir,
            cl -> {
              try (var mateu = TestMateu.withUis()) {
                return List.of(ask(mateu, p, "staff"), ask(mateu, p, "boss"));
              }
            });
    assertAll(
        place + " | " + key,
        () -> assertEquals(false, seen.get(0).contains("HUSH"), "staff: " + seen.get(0)),
        () ->
            assertEquals(
                true, p.has("boss") || seen.get(1).contains("HUSH"), "boss: " + seen.get(1)));
  }

  private static String ask(TestMateu mateu, JsonNode p, String role) {
    try {
      return JSON.valueToTree(
              mateu.run(
                  RunActionRqDto.builder()
                      .route(p.path("at").asText("/p"))
                      .consumedRoute("_empty")
                      .serverSideType(p.has("typed") ? PlacesPage.class.getName() : "")
                      .actionId(p.path("action").asText(""))
                      .initiatorComponentId("x")
                      .componentState(
                          p.has("state") ? JSON.convertValue(p.get("state"), Map.class) : Map.of())
                      .build(),
                  TestIdentities.headersWithRoles(role)))
          .toString();
    } catch (MateuForbiddenException e) {
      return "403";
    } catch (io.mateu.uidl.UserFacingException e) {
      return e.getMessage();
    }
  }

  /** {@code anyRoute.besides}: that they are there takes nothing from the class above them. */
  public static class OwnPageBelow extends OwnPage {}

  public static class OwnPageBeside extends OwnPage {}

  @io.mateu.uidl.annotations.UI("/own-page-below")
  public static class RoutedOwnPageBelow extends OwnPage {}

  @io.mateu.uidl.annotations.UI("/own-page")
  public static class OwnPage extends PlacesPage {}

  @io.mateu.uidl.annotations.UI("/other-page")
  public static class OtherPage {
    public String name = "other";
  }

  /** Reached only from the menu of {@link Shell}. */
  public static class MenuPage extends PlacesPage {}

  public static class Group {
    @io.mateu.uidl.annotations.Menu public MenuPage inner;
  }

  @io.mateu.uidl.annotations.UI("/shell")
  public static class Shell {
    @io.mateu.uidl.annotations.Menu public MenuPage entry;
    @io.mateu.uidl.annotations.Menu public Group group;
    @io.mateu.uidl.annotations.Menu public OtherPage other;
  }

  /** Reached only from menus built in code. */
  public static class CodedPage extends PlacesPage {}

  public static class Holder {
    public CodedPage page;

    public CodedPage make() {
      return new CodedPage();
    }
  }

  private static io.mateu.uidl.interfaces.Actionable link(String path) {
    return new io.mateu.uidl.data.FieldLink(path, "Coded", Holder.class, "page");
  }

  @io.mateu.uidl.annotations.UI("/coded")
  public static class CodedMenu implements io.mateu.uidl.interfaces.MenuSupplier {
    @Override
    public List<io.mateu.uidl.interfaces.Actionable> menu(
        io.mateu.uidl.interfaces.HttpRequest httpRequest) {
      return List.of(
          link("/entry"), new io.mateu.uidl.data.MethodLink("/made", "Made", Holder.class, "make"));
    }
  }

  @io.mateu.uidl.annotations.UI("/coded-app")
  public static class CodedApp implements io.mateu.uidl.fluent.AppSupplier {
    @Override
    public io.mateu.uidl.fluent.AppShell getApp(io.mateu.uidl.interfaces.HttpRequest httpRequest) {
      return io.mateu.uidl.fluent.AppShell.builder()
          .title("Coded")
          .route("/coded-app")
          .menu(List.of(link("/entry")))
          .build();
    }
  }

  @io.mateu.uidl.annotations.UI("/fields")
  public static class CodedFields {
    @io.mateu.uidl.annotations.Menu
    public io.mateu.uidl.interfaces.Actionable entry = link("/entry");

    @io.mateu.uidl.annotations.Menu
    public io.mateu.uidl.interfaces.MenuSupplier group = request -> List.of(link("/inner"));
  }

  /** Its field declares only the class above it. */
  public static class HeldPage extends PlacesPage {}

  /** Its field declares nothing. */
  public static class AnyPage extends PlacesPage {}

  @io.mateu.uidl.annotations.UI("/held")
  public static class Held {
    @io.mateu.uidl.annotations.Menu public PlacesPage entry = new HeldPage();
    @io.mateu.uidl.annotations.Menu public Object any = new AnyPage();
    @io.mateu.uidl.annotations.Menu public OtherPage other;
  }

  /** Its entry is only in the menu of who may open it. */
  public static class LeftOutPage extends PlacesPage {}

  /** Nothing but running the supplier says what it builds. */
  public static class BuiltPage extends PlacesPage {}

  public static class LeftOut {
    public LeftOutPage page;
  }

  @io.mateu.uidl.annotations.UI("/left")
  public static class LeftOutMenu implements io.mateu.uidl.interfaces.MenuSupplier {
    @Override
    public List<io.mateu.uidl.interfaces.Actionable> menu(
        io.mateu.uidl.interfaces.HttpRequest httpRequest) {
      var out = new java.util.ArrayList<io.mateu.uidl.interfaces.Actionable>();
      out.add(
          new io.mateu.uidl.data.ContentLink(
              "/built", "Built", rq -> new io.mateu.uidl.data.EmbeddedView(new BuiltPage())));
      if (httpRequest != null
          && "boss".equals(httpRequest.getHeaderValue(TestIdentities.ROLES_HEADER))) {
        out.add(new io.mateu.uidl.data.FieldLink("/entry", "Entry", LeftOut.class, "page"));
      }
      return out;
    }
  }

  static java.util.function.Supplier<? extends PlacesPage> opened = PlacesPage::new;

  private static Message kept(Stream<PlacesPage> held) {
    var all = held.toList();
    return new Message(
        !all.isEmpty()
                && all.stream()
                    .allMatch(one -> "HUSH-own".equals(one.own) && "server".equals(one.fixed))
            ? "is-kept"
            : "is-changed");
  }

  @io.mateu.uidl.annotations.UI("/holds-field")
  public static class HoldsField {
    public PlacesPage held = opened.get();

    @Button
    public Message kept() {
      return WhoSeesWhatSyncTest.kept(Stream.of(held));
    }
  }

  @io.mateu.uidl.annotations.UI("/holds-list")
  public static class HoldsList {
    public List<PlacesPage> many = new java.util.ArrayList<>(List.of(opened.get()));

    @Button
    public Message kept() {
      return WhoSeesWhatSyncTest.kept(many.stream());
    }
  }

  public static class Middle {
    public PlacesPage held = opened.get();
  }

  @io.mateu.uidl.annotations.UI("/holds-nested")
  public static class HoldsNested {
    public Middle mid = new Middle();

    @Button
    public Message kept() {
      return WhoSeesWhatSyncTest.kept(Stream.of(mid.held));
    }
  }

  public static class Lists {
    public List<PlacesPage> many = new java.util.ArrayList<>(List.of(opened.get()));
  }

  @io.mateu.uidl.annotations.UI("/holds-lists")
  public static class HoldsLists {
    public List<Lists> groups = new java.util.ArrayList<>(List.of(new Lists()));

    @Button
    public Message kept() {
      return WhoSeesWhatSyncTest.kept(groups.stream().flatMap(group -> group.many.stream()));
    }
  }

  private static final Map<String, Class<?>> HOLDERS =
      Map.of(
          "{holds-field}", HoldsField.class,
          "{holds-list}", HoldsList.class,
          "{holds-nested}", HoldsNested.class,
          "{holds-lists}", HoldsLists.class);

  private static void held(TestMateu mateu, JsonNode any, List<String> out) {
    for (var holder : any.get("holders")) {
      var at = holder.get("at").asText();
      var type = HOLDERS.get(holder.get("type").asText()).getName();
      if (!ask(mateu, "boss", at, "", type, "").contains("HUSH-own")) {
        out.add("boss does not see it at " + at);
      }
      if (ask(mateu, "staff", at, "", type, "").contains("HUSH")) {
        out.add("staff sees it at " + at);
      }
      for (var post : any.get("posts")) {
        if (!ask(mateu, "staff", at, "", type, "kept", with(holder, post)).contains("is-kept")) {
          out.add("staff changes it at " + at + " with " + post);
        }
      }
      if (!ask(mateu, "boss", at, "", type, "kept", with(holder, any.get("changes")))
          .contains("is-changed")) {
        out.add("boss does not change it at " + at);
      }
    }
    var host = HostPage.class.getName();
    var action = any.get("heldIn").asText();
    if (ask(mateu, "staff", "/host-page", "", host, action).contains("HUSH")) {
      out.add("staff sees it in the dialog of a page that has it");
    }
    if (!ask(mateu, "boss", "/host-page", "", host, action).contains("HUSH-own")) {
      out.add("boss does not see it in the dialog of a page that has it");
    }
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> with(JsonNode holder, JsonNode post) {
    try {
      return JSON.readValue(
          holder.get("state").toString().replace("\"<it>\"", post.toString()), Map.class);
    } catch (java.io.IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }

  @io.mateu.uidl.annotations.UI("/host-page")
  public static class HostPage {
    public String name = "host";

    @io.mateu.uidl.annotations.Button
    public Object holder() {
      return io.mateu.uidl.data.Dialog.builder()
          .headerTitle("d")
          .content(new io.mateu.uidl.data.EmbeddedView(new HoldsField()))
          .build();
    }

    @io.mateu.uidl.annotations.Button
    public Object dialog() {
      return io.mateu.uidl.data.Dialog.builder()
          .headerTitle("d")
          .content(new io.mateu.uidl.data.EmbeddedView(opened.get()))
          .build();
    }

    @io.mateu.uidl.annotations.Button
    public Object drawer() {
      return io.mateu.uidl.data.Drawer.builder()
          .headerTitle("d")
          .content(new io.mateu.uidl.data.EmbeddedView(opened.get()))
          .build();
    }
  }

  static Stream<Arguments> guards() throws Exception {
    return StreamSupport.stream(table().get("anyRoute").get("guards").spliterator(), false)
        .map(g -> Arguments.of(g.get("guard").asText(), g));
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("guards")
  void itStaysClosedWhateverTheRequestNames(String guard, JsonNode g) throws Exception {
    var any = table().get("anyRoute");
    opened =
        switch (g.get("class").asText()) {
          case "page" -> PlacesPage::new;
          case "own" -> OwnPage::new;
          case "coded" -> CodedPage::new;
          case "held" -> HeldPage::new;
          case "any" -> AnyPage::new;
          case "left" -> LeftOutPage::new;
          case "built" -> BuiltPage::new;
          default -> MenuPage::new;
        };
    var names =
        Map.of("{class}", opened.get().getClass().getName(), "{other}", OtherPage.class.getName());
    var files = new HashMap<String, String>();
    g.get("files")
        .fields()
        .forEachRemaining(
            f ->
                files.put(
                    f.getKey(),
                    f.getValue()
                        .asText()
                        .replace("{page}", PlacesPage.class.getName())
                        .replace("{class}", names.get("{class}"))));
    io.mateu.core.application.runaction.PartialRegistry.instance().reset();
    io.mateu.core.infra.security.ClientLockedFields.reset();
    SpecsDir.write(dir, files);
    var open = g.path("open").asText(null);
    var at = g.get("at").asText();
    var said =
        SpecsDir.over(
            dir,
            cl -> {
              try (var mateu =
                  TestMateu.withUis(
                      OwnPage.class,
                      OwnPageBelow.class,
                      OwnPageBeside.class,
                      RoutedOwnPageBelow.class,
                      OtherPage.class,
                      HostPage.class,
                      HoldsField.class,
                      HoldsList.class,
                      HoldsNested.class,
                      HoldsLists.class,
                      Shell.class,
                      CodedMenu.class,
                      CodedApp.class,
                      CodedFields.class,
                      Held.class,
                      LeftOutMenu.class)) {
                var out = new java.util.ArrayList<String>();
                var routes = new java.util.ArrayList<JsonNode>();
                any.get("routes").forEach(routes::add);
                g.path("routes").forEach(routes::add);
                for (var route : routes) {
                  if (route.asText().equals(open)
                      || g.get("skip").toString().contains("\"" + route.asText() + "\"")) {
                    continue;
                  }
                  for (var consumed : any.get("consumed")) {
                    for (var type : any.get("types")) {
                      for (var action : new String[] {"", "act"}) {
                        if (ask(
                                mateu,
                                "staff",
                                route.asText(),
                                consumed.asText(),
                                names.getOrDefault(type.asText(), ""),
                                action)
                            .contains("HUSH")) {
                          out.add(
                              (action.isEmpty() ? "read" : action)
                                  + " at "
                                  + route
                                  + ", consumed "
                                  + consumed
                                  + ", type "
                                  + type);
                        }
                      }
                    }
                  }
                }
                var type = names.get("{class}");
                var hosted = g.path("hosted").asBoolean(true);
                var host = HostPage.class.getName();
                for (var action : any.get("hostActions")) {
                  if (!ask(mateu, "boss", "/host-page", "", host, action.asText())
                      .contains("HUSH-own")) {
                    out.add("boss does not see the host's " + action);
                  }
                  if (hosted
                      && ask(mateu, "staff", "/host-page", "", host, action.asText())
                          .contains("HUSH")) {
                    out.add("in the host's " + action);
                  }
                }
                if (hosted) {
                  held(mateu, any, out);
                }
                if (ask(mateu, "staff", "/host-page", "", type, "tell").contains("fixed=")
                    != hosted) {
                  out.add("what is open in the host");
                }
                for (var role : hosted ? new String[] {"staff", "boss"} : new String[0]) {
                  if (!ask(mateu, role, "/host-page", "", type, "tell", Map.of("fixed", "forged"))
                      .contains("boss".equals(role) ? "fixed=forged" : "fixed=server")) {
                    out.add("the locked field, for " + role);
                  }
                }
                if (!ask(
                        mateu,
                        "boss",
                        at,
                        "",
                        List.of("page", "own").contains(g.get("class").asText()) ? "" : type,
                        "")
                    .contains("HUSH-own")) {
                  out.add("boss does not read it");
                }
                if (!ask(mateu, "boss", at, "", type, "act").contains("HUSH-acted")) {
                  out.add("boss does not run it");
                }
                if (open != null && !ask(mateu, "staff", open, "", type, "act").contains("HUSH")) {
                  out.add("staff does not run it on the open route");
                }
                return out;
              }
            });
    assertEquals(List.of(), said, guard);
  }

  /** A button of a page of the app mounted at {@code base}, as the browser sends it. */
  private static void pressed(
      TestMateu mateu, String role, String base, String route, String type) {
    var rq =
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute("")
            .serverSideType(type)
            .actionId("act")
            .initiatorComponentId("x")
            .componentState(Map.of())
            .build();
    var request = new io.mateu.core.testutil.FakeHttpRequest(rq).withAttribute("baseUrl", base);
    TestIdentities.headersWithRoles(role).forEach(request::withHeader);
    try {
      mateu.service().runAction("", rq, base, request).blockFirst();
    } catch (Throwable refused) {
      throw new AssertionError(refused);
    }
  }

  /** And also when the first to ask is a button of the page, that sends its class. */
  @ParameterizedTest
  @org.junit.jupiter.params.provider.CsvSource({"entry,staff", "built,staff", "entry,boss"})
  void theLogNamesTheFileThatProtectsNoClass(String entry, String role) {
    var type = (entry.equals("built") ? BuiltPage.class : LeftOutPage.class).getName();
    SpecsDir.write(
        dir,
        Map.of(
            "left/" + entry + ".yaml",
            "layout: {type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}"));
    var logger =
        (ch.qos.logback.classic.Logger)
            org.slf4j.LoggerFactory.getLogger(
                io.mateu.core.application.runaction.YamlUidlLoader.class);
    var log = new ch.qos.logback.core.read.ListAppender<ch.qos.logback.classic.spi.ILoggingEvent>();
    log.start();
    logger.addAppender(log);
    try {
      SpecsDir.over(
          dir,
          cl -> {
            try (var mateu = TestMateu.withUis(LeftOutMenu.class, OtherPage.class)) {
              for (var i = 0; i < 2; i++) {
                pressed(mateu, role, "/left", "/" + entry, type);
              }
              return null;
            }
          });
    } finally {
      logger.detachAppender(log);
    }
    assertEquals(
        1,
        log.list.stream()
            .filter(event -> event.getLevel() == ch.qos.logback.classic.Level.WARN)
            .map(ch.qos.logback.classic.spi.ILoggingEvent::getFormattedMessage)
            .filter(
                m ->
                    m.contains("left/" + entry + ".yaml")
                        && m.contains("isn't protecting the class")
                        && m.contains("viewModel: "))
            .count(),
        log.list.toString());
  }

  /** Without {@code viewModel:} it holds at the entry's own path, and the log says what to add. */
  @ParameterizedTest
  @org.junit.jupiter.params.provider.ValueSource(strings = {"entry", "built"})
  void aFileThatNamesNoClassHoldsAtItsPathAndIsSaid(String entry) throws Exception {
    var layout =
        StreamSupport.stream(table().get("anyRoute").get("guards").spliterator(), false)
            .filter(g -> g.get("at").asText().equals("/shell/entry"))
            .findFirst()
            .orElseThrow()
            .get("files")
            .get("shell/entry.yaml")
            .asText();
    io.mateu.core.application.runaction.PartialRegistry.instance().reset();
    io.mateu.core.infra.security.ClientLockedFields.reset();
    SpecsDir.write(
        dir,
        Map.of(
            "left/" + entry + ".yaml",
            layout,
            "routes.yaml",
            "routes: [{route: /elsewhere, layout: else.yaml, access: {roles: [boss]}}]",
            "else.yaml",
            "layout: {type: Text, text: x}",
            "sources.yaml",
            "sources: {}",
            "partials/part.yaml",
            "- {type: Text, text: x, eyesOnly: {roles: [boss]}}"));
    var logger =
        (ch.qos.logback.classic.Logger)
            org.slf4j.LoggerFactory.getLogger(
                io.mateu.core.application.runaction.YamlUidlLoader.class);
    var log = new ch.qos.logback.core.read.ListAppender<ch.qos.logback.classic.spi.ILoggingEvent>();
    log.start();
    logger.addAppender(log);
    try {
      SpecsDir.over(
          dir,
          cl -> {
            try (var mateu = TestMateu.withUis(LeftOutMenu.class, OtherPage.class)) {
              var type = (entry.equals("built") ? BuiltPage.class : LeftOutPage.class).getName();
              var shell = LeftOutMenu.class.getName();
              for (var as : new String[] {"", type, shell}) {
                for (var action : new String[] {"", "act"}) {
                  assertEquals(
                      false,
                      ask(mateu, "staff", "/left/" + entry, "", as, action).contains("HUSH"),
                      "staff, as '" + as + "' " + action);
                }
              }
              assertEquals(
                  true, ask(mateu, "boss", "/left/" + entry, "", type, "").contains("HUSH-own"));
              return null;
            }
          });
    } finally {
      logger.detachAppender(log);
    }
    var said =
        log.list.stream()
            .map(ch.qos.logback.classic.spi.ILoggingEvent::getFormattedMessage)
            .filter(m -> m.contains("left/" + entry + ".yaml") && m.contains("viewModel: "))
            .toList();
    assertEquals(1, said.size(), said.toString());
    // looking for it reads as pages none of the files that are not
    assertEquals(
        List.of(),
        log.list.stream()
            .map(ch.qos.logback.classic.spi.ILoggingEvent::getFormattedMessage)
            .filter(m -> m.startsWith("Could not read"))
            .toList());
  }

  private static String ask(
      TestMateu mateu, String role, String route, String consumed, String type, String action) {
    return ask(mateu, role, route, consumed, type, action, Map.of());
  }

  private static String ask(
      TestMateu mateu,
      String role,
      String route,
      String consumed,
      String type,
      String action,
      Map<String, Object> state) {
    try {
      return JSON.valueToTree(
              mateu.run(
                  RunActionRqDto.builder()
                      .route(route)
                      .consumedRoute(consumed)
                      .serverSideType(type)
                      .actionId(action)
                      .initiatorComponentId("x")
                      .componentState(state)
                      .build(),
                  TestIdentities.headersWithRoles(role)))
          .toString();
    } catch (MateuForbiddenException e) {
      return "403";
    } catch (io.mateu.uidl.UserFacingException e) {
      return String.valueOf(e.getMessage());
    }
  }
}
