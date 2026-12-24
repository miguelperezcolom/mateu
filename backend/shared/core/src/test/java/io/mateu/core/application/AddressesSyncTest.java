package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.application.runaction.RunActionUseCase;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.FakeHttpRequest;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.EditableOnlyWhenCreating;
import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Restorable;
import io.mateu.uidl.security.CallerIdentity;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * conformance/who-sees-what/addresses.json: the address of a record says who may open it, however
 * it is written and wherever the request names the record. .NET, Python and TypeScript run the same
 * table.
 */
class AddressesSyncTest {

  static final List<String> DID = new ArrayList<>();
  static final ObjectMapper JSON =
      new ObjectMapper()
          .registerModule(new JavaTimeModule())
          .disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);

  public static class Room implements Identifiable {
    public String id;
    public String name;

    public Room() {}

    Room(String id, String name) {
      this.id = id;
      this.name = name;
    }

    @Override
    public String id() {
      return id;
    }

    @ViewToolbarButton
    public Message approve() {
      DID.add("approve " + id);
      return Message.success("approved");
    }
  }

  public static class RoomByHand implements Identifiable {
    @EditableOnlyWhenCreating public String id;
    public String name;

    public RoomByHand() {}

    RoomByHand(String id, String name) {
      this.id = id;
      this.name = name;
    }

    @Override
    public String id() {
      return id;
    }
  }

  static <T extends Identifiable> CrudStore<T> store(List<T> rooms) {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return rooms.stream().filter(room -> room.id().equals(id)).findFirst();
      }

      @Override
      public String save(T room) {
        var id = room.id() == null ? "9" : room.id();
        DID.add("save " + id);
        return id;
      }

      @Override
      public List<T> findAll() {
        return rooms;
      }

      @Override
      public void deleteAllById(List<String> ids) {
        ids.forEach(id -> DID.add("delete " + id));
      }
    };
  }

  static CrudStore<Room> rooms() {
    return store(List.of(new Room("7", "SEVEN"), new Room("8", "EIGHT")));
  }

  @UI("/addressed")
  public static class Rooms extends AutoCrud<Room> implements Restorable<String> {
    @Override
    public CrudStore<Room> store() {
      return rooms();
    }

    @Override
    public void restoreAllById(List<String> ids, HttpRequest httpRequest) {
      ids.forEach(id -> DID.add("restore " + id));
    }

    @ListToolbarButton
    public void mark(List<Room> rows) {
      rows.forEach(room -> DID.add("mark " + room.id));
    }
  }

  /** The list inside a record: the routes file gives it its address. */
  public static class Nested extends AutoCrud<Room> {
    @Override
    public CrudStore<Room> store() {
      return rooms();
    }
  }

  /** The list under a base path: the routes file gives it its address. */
  public static class Mounted extends AutoCrud<Room> {
    @Override
    public CrudStore<Room> store() {
      return rooms();
    }
  }

  @UI("/addressed-drawer")
  public static class Drawer extends AutoCrud<Room> {
    @Override
    public CrudStore<Room> store() {
      return rooms();
    }

    @Override
    public boolean editInDrawer() {
      return true;
    }
  }

  @UI("/addressed-inline")
  @InlineEditing
  public static class Inline extends AutoCrud<Room> {
    @Override
    public CrudStore<Room> store() {
      return rooms();
    }
  }

  @UI("/addressed-typed")
  public static class Typed extends AutoCrud<RoomByHand> {
    @Override
    public CrudStore<RoomByHand> store() {
      return AddressesSyncTest.store(
          List.of(new RoomByHand("7", "SEVEN"), new RoomByHand("8", "EIGHT")));
    }
  }

  @UI("/addressed-desk")
  @App(presence = true)
  public static class Desk {
    @Menu String home = "/";
  }

  static final Map<String, Class<?>> LISTS =
      Map.of(
          "rooms",
          Rooms.class,
          "drawer",
          Drawer.class,
          "inline",
          Inline.class,
          "typed",
          Typed.class,
          "nested",
          Nested.class,
          "mounted",
          Mounted.class);

  private static final String SHOP = "/addressed-shop";

  private static String addressOf(Class<?> list) {
    return list == Nested.class
        ? "/addressed-guests/3/rooms"
        : list == Mounted.class ? "/list" : list.getAnnotation(UI.class).value();
  }

  record Answer(boolean refused, boolean shows, String did) {}

  @TempDir Path specs;

  private static JsonNode table() {
    try {
      var root = Path.of("").toAbsolutePath();
      while (!Files.isDirectory(root.resolve("conformance/who-sees-what"))) {
        root = root.getParent();
      }
      return JSON.readTree(root.resolve("conformance/who-sees-what/addresses.json").toFile());
    } catch (java.io.IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }

  static Stream<Arguments> cases() {
    return Stream.of("closed", "one")
        .flatMap(
            closed ->
                StreamSupport.stream(table().get(closed).spliterator(), false)
                    .map(c -> Arguments.of(closed, c.get("name").asText(), c)));
  }

  private <T> T served(String closed, Function<TestMateu, T> asked) throws Exception {
    var routes = new StringBuilder("type: Routes\nroutes:\n");
    var record = closed.equals("one") ? "/7" : "/:id";
    for (var list : LISTS.values()) {
      if (!list.isAnnotationPresent(UI.class)) {
        continue;
      }
      routes
          .append("  - {route: '")
          .append(list.getAnnotation(UI.class).value().substring(1))
          .append(record)
          .append("', access: {roles: [boss]}}\n");
    }
    routes
        .append("  - {route: 'addressed-guests/:guest/rooms', viewModel: '")
        .append(Nested.class.getName())
        .append("'}\n  - {route: 'addressed-guests/:guest/rooms")
        .append(record)
        .append("', access: {roles: [boss]}}\n");
    var shop =
        "type: Routes\nbasePath: "
            + SHOP
            + "\nroutes:\n  - {route: list, viewModel: '"
            + Mounted.class.getName()
            + "'}\n  - {route: 'list"
            + record
            + "', access: {roles: [boss]}}\n";
    SpecsDir.write(
        specs, Map.of("routes.yaml", routes.toString(), "addressed-shop/routes.yaml", shop));
    return SpecsDir.over(
        specs,
        cl -> {
          try (var mateu =
              TestMateu.withUis(Rooms.class, Drawer.class, Inline.class, Typed.class, Desk.class)) {
            return asked.apply(mateu);
          }
        });
  }

  @SuppressWarnings("unchecked")
  private static Answer ask(TestMateu mateu, JsonNode c, String who) {
    var type = LISTS.get(c.get("list").asText());
    var list = addressOf(type);
    // a browser under a base path sends the address without it
    var base = type == Mounted.class ? SHOP : "";
    var state = c.has("state") ? JSON.convertValue(c.get("state"), Map.class) : Map.of();
    var parameters =
        c.has("parameters") ? JSON.convertValue(c.get("parameters"), Map.class) : Map.of();
    DID.clear();
    try {
      var answer =
          JSON.writeValueAsString(
              runAt(
                  mateu,
                  base,
                  RunActionRqDto.builder()
                      .route(c.path("address").asText(base + list).substring(base.length()))
                      .consumedRoute(c.path("consumed").asText(list))
                      .serverSideType(type.getName())
                      .actionId(c.path("action").asText(""))
                      .componentState(state)
                      .parameters(parameters)
                      .initiatorComponentId("x")
                      .build(),
                  who));
      return new Answer(
          false, answer.contains("SEVEN") && !answer.contains("EIGHT"), String.join(";", DID));
    } catch (Throwable refused) {
      assertThat(MateuForbiddenException.find(refused)).as("%s", refused).isNotNull();
      return new Answer(true, false, String.join(";", DID));
    }
  }

  @ParameterizedTest(name = "{0}: {1}")
  @MethodSource("cases")
  void theAddressOfARecordSaysWhoOpensIt(String closed, String name, JsonNode c) throws Exception {
    var answers = served(closed, mateu -> List.of(ask(mateu, c, "boss"), ask(mateu, c, "staff")));
    var boss = answers.get(0);
    var staff = answers.get(1);

    assertThat(boss.refused()).isFalse();
    if (c.has("shows")) {
      assertThat(boss.shows()).isTrue();
    }
    if (c.has("does")) {
      assertThat(boss.did()).isEqualTo(c.get("does").asText());
    }
    switch (c.get("staff").asText()) {
      case "refused" -> assertThat(staff).isEqualTo(new Answer(true, false, ""));
      case "allowed" -> assertThat(staff).isEqualTo(boss);
      default -> {
        assertThat(staff.shows()).isFalse();
        assertThat(staff.did()).doesNotContain("7");
      }
    }
  }

  /** Meant: the address of the record is the list's, whichever address the list is shown at. */
  @ParameterizedTest
  @ValueSource(strings = {"/desk/addressed/7", "/Addressed/7", "/other/7", "/other/7/edit"})
  void aListShownAtAnotherAddressKeepsWhatItsOwnSaysOfItsRecords(String address) throws Exception {
    for (var consumed : List.of("/addressed", address.replaceAll("/7.*", ""))) {
      var c =
          JSON.createObjectNode()
              .put("list", "rooms")
              .put("address", address)
              .put("consumed", consumed);
      var staff = served("closed", mateu -> ask(mateu, c, "staff"));
      assertThat(staff.shows()).as(consumed).isFalse();
      if (!consumed.equals("/addressed")) {
        assertThat(staff.refused()).isTrue();
        assertThat(served("closed", mateu -> ask(mateu, c, "boss")).shows()).isTrue();
      }
    }
  }

  @Test
  void anAddressIsReadInItsFinalForm() {
    for (var pair : table().get("final")) {
      assertThat(RunActionUseCase.finalAddress(pair.get(0).asText()))
          .isEqualTo(pair.get(1).asText());
    }
    assertThat(RunActionUseCase.finalAddress(null)).isNull();
  }

  @Test
  void whoMayNotOpenARecordIsNotToldWhoIsOnIt() throws Exception {
    var presence = table().get("presence");
    for (var route : presence.get("closed")) {
      var told =
          served(
              "one",
              mateu ->
                  List.of(on(mateu, route.asText(), "boss"), on(mateu, route.asText(), "staff")));
      assertThat(told.get(0)).contains("\"key\":\"" + presence.get("record").asText() + "|");
      assertThat(told.get(1)).doesNotContain("PresenceChanged");
    }
  }

  private static String on(TestMateu mateu, String route, String who) {
    var rq =
        RunActionRqDto.builder()
            .route("/")
            .consumedRoute("_empty")
            .serverSideType(Desk.class.getName())
            .actionId("_presence")
            .componentState(Map.of())
            .parameters(Map.of("route", route, "view", "", "tab", who, "state", "viewing"))
            .initiatorComponentId("x")
            .build();
    try {
      return JSON.writeValueAsString(runAt(mateu, "", rq, who));
    } catch (Throwable e) {
      throw new IllegalStateException(e);
    }
  }

  private static Object runAt(TestMateu mateu, String base, RunActionRqDto rq, String who)
      throws Throwable {
    var request = new FakeHttpRequest(rq).withAttribute("baseUrl", base);
    request.withPrincipal(
        new io.mateu.core.infra.security.AuthenticatedPrincipal(
            CallerIdentity.withRoles(who, List.of(who))));
    return mateu.service().runAction("", rq, base, request).collectList().block();
  }
}
