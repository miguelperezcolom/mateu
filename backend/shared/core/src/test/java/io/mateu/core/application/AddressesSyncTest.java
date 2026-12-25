package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.application.runaction.RunActionUseCase;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.infra.declarative.orchestrators.crud.CrudFormState;
import io.mateu.core.testutil.FakeHttpRequest;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EditableOnlyWhenCreating;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.Trigger;
import io.mateu.uidl.annotations.TriggerType;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.data.CrudDisplay;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.Toggle;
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
import org.junit.jupiter.params.provider.CsvSource;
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

  public static class Extra {
    public String note;

    @Button
    public void accept() {
      DID.add("accept");
    }
  }

  @Trigger(type = TriggerType.OnValueChange, actionId = "changed", propertyName = "name")
  public static class Room implements Identifiable {
    public String id;
    public String name;
    public Extra extra = new Extra();

    public Room() {}

    Room(String id, String name) {
      this.id = id;
      this.name = name;
    }

    @Override
    public String id() {
      return id;
    }

    @Button
    public void ring() {
      DID.add("ring");
    }

    @Action
    public void changed() {
      DID.add("changed");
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

    @Override
    public CrudDisplay display() {
      return CrudDisplay.defaults().toBuilder().saveAndNext(Toggle.on).build();
    }

    @Override
    public Object nextIdAfter(Object currentId, HttpRequest httpRequest) {
      return "7".equals(currentId) ? "8" : "7";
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

  /** The list that finds record 7 under 07, too. */
  @UI("/addressed-loose")
  public static class Loose extends AutoCrud<RoomByHand> {
    @Override
    public CrudStore<RoomByHand> store() {
      var rooms = List.of(new RoomByHand("7", "SEVEN"), new RoomByHand("8", "EIGHT"));
      var store = AddressesSyncTest.store(rooms);
      return new CrudStore<>() {
        @Override
        public Optional<RoomByHand> findById(String id) {
          return store.findById(id.strip().replaceFirst("^[+0]+", ""));
        }

        @Override
        public String save(RoomByHand room) {
          return store.save(room);
        }

        @Override
        public List<RoomByHand> findAll() {
          return rooms;
        }

        @Override
        public void deleteAllById(List<String> ids) {
          store.deleteAllById(ids);
        }
      };
    }
  }

  /** The list that writes its own save and create. */
  public abstract static class WritesItsOwn extends Crud<Room, Room, Room, Object, Room, String> {
    @Override
    public ListingData<Room> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(rooms().findAll());
    }

    @Override
    public Room view(String id, HttpRequest httpRequest) {
      return rooms().findById(id).orElse(null);
    }

    @Override
    public Room edit(String id, HttpRequest httpRequest) {
      return rooms().findById(id).orElse(null);
    }

    @Override
    public Room creationForm(HttpRequest httpRequest) {
      return new Room();
    }

    @Override
    public String save(HttpRequest httpRequest) {
      return written("save ", httpRequest);
    }

    @Override
    public String create(HttpRequest httpRequest) {
      return written("create ", httpRequest);
    }

    private static String written(String how, HttpRequest httpRequest) {
      var id = String.valueOf(CrudFormState.of(httpRequest).get("id"));
      DID.add(how + id);
      return id;
    }

    @Override
    public void deleteAllById(List<String> ids, HttpRequest httpRequest) {
      ids.forEach(id -> DID.add("delete " + id));
    }
  }

  @UI("/addressed-hand")
  public static class ByHand extends WritesItsOwn {}

  public static class Numbered {
    public Integer id;
    public String name;

    public Numbered() {}

    Numbered(Integer id, String name) {
      this.id = id;
      this.name = name;
    }
  }

  /** The list that writes its own save, whose ids are numbers. */
  @UI("/addressed-numbers")
  public static class Numbers
      extends Crud<Numbered, Numbered, Numbered, Object, Numbered, Integer> {
    @Override
    public ListingData<Numbered> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(view(7, httpRequest), view(8, httpRequest)));
    }

    @Override
    public Numbered view(Integer id, HttpRequest httpRequest) {
      return id == 7 ? new Numbered(7, "SEVEN") : id == 8 ? new Numbered(8, "EIGHT") : null;
    }

    @Override
    public Numbered edit(Integer id, HttpRequest httpRequest) {
      return view(id, httpRequest);
    }

    @Override
    public Numbered creationForm(HttpRequest httpRequest) {
      return new Numbered();
    }

    @Override
    public Integer create(HttpRequest httpRequest) {
      return null;
    }

    @Override
    public void deleteAllById(List<Integer> ids, HttpRequest httpRequest) {}

    @Override
    public Integer save(HttpRequest httpRequest) {
      // in its own way, as an application may
      var said = String.valueOf(httpRequest.getComponentState(Map.class).get("id"));
      var id = Integer.valueOf(said.trim());
      DID.add("save " + id);
      return id;
    }
  }

  /** The list with two addresses in the routes file. */
  public static class Twice extends Nested {}

  /** The list inside a page. */
  public static class Within extends Nested {}

  @UI("/addressed-page")
  public static class Page {
    public String name = "Page";
    @Subresource public Within rooms;
  }

  /** The list that only menus open. */
  public static class InMenus extends WritesItsOwn implements Restorable<String> {
    @Override
    public void restoreAllById(List<String> ids, HttpRequest httpRequest) {
      ids.forEach(id -> DID.add("restore " + id));
    }
  }

  @UI("/addressed-front-desk")
  @App
  public static class FrontDesk {
    @Menu InMenus rooms;
  }

  @UI("/addressed-back-desk")
  @App
  public static class BackDesk {
    @Menu InMenus rooms;
  }

  @UI("/addressed-boss-desk")
  @App
  public static class BossDesk {
    @Menu
    @EyesOnly(roles = "boss")
    InMenus rooms;
  }

  /** The page that only the routes file names. */
  public static class Folder {
    @Subresource public Within rooms;
  }

  /** The page whose items show the list. */
  @UI("/addressed-street")
  public static class Street {
    public List<House> houses = new java.util.ArrayList<>();
  }

  public static class House {
    @Subresource public Within rooms;
  }

  /** The record whose page shows the list. */
  public static class Person extends Room {
    @Subresource public Within rooms;
  }

  @UI("/addressed-people")
  public static class People extends AutoCrud<Person> {
    @Override
    public CrudStore<Person> store() {
      return AddressesSyncTest.store(List.<Person>of());
    }
  }

  @UI("/addressed-closed/7")
  public static class Closed {
    public String name = "Closed";
  }

  @UI("/addressed-desk")
  @App(presence = true)
  public static class Desk {
    @Menu String home = "/";
  }

  static final Map<String, Class<?>> LISTS =
      Map.ofEntries(
          Map.entry("rooms", Rooms.class),
          Map.entry("drawer", Drawer.class),
          Map.entry("inline", Inline.class),
          Map.entry("typed", Typed.class),
          Map.entry("loose", Loose.class),
          Map.entry("nested", Nested.class),
          Map.entry("mounted", Mounted.class),
          Map.entry("byhand", ByHand.class),
          Map.entry("numbered", Numbers.class),
          Map.entry("twice", Twice.class),
          Map.entry("within", Within.class),
          Map.entry("menus", InMenus.class));

  /** The only address that asks for the role. */
  private static final Map<String, String> ALONE =
      Map.of(
          "page", "addressed-closed/7",
          "unknown", "addressed-stays/7",
          "tied", "addressed-page/rooms/7",
          "below", "addressed-people/:id/rooms/7",
          "bound", "addressed-folders/:folder/rooms/:id",
          "deep", "addressed-street/houses/:house/rooms/:id",
          "menu", "addressed-front-desk/rooms/:id",
          "served", "addressed-desk/addressed/:id");

  private static final String SHOP = "/addressed-shop";

  private static String addressOf(Class<?> list) {
    return Map.<Class<?>, String>of(
            Nested.class,
            "/addressed-guests/3/rooms",
            Mounted.class,
            "/list",
            Twice.class,
            "/addressed-front/list",
            Within.class,
            "/addressed-page",
            InMenus.class,
            "/rooms")
        .getOrDefault(
            list, list.isAnnotationPresent(UI.class) ? list.getAnnotation(UI.class).value() : null);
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
    return Stream.of(
            "closed", "one", "edit", "new", "unknown", "page", "tied", "below", "bound", "deep",
            "menu", "served")
        .flatMap(
            closed ->
                StreamSupport.stream(table().get(closed).spliterator(), false)
                    .filter(c -> !c.path("notIn").toString().contains("\"java\""))
                    .map(c -> Arguments.of(closed, c.get("name").asText(), c)));
  }

  private <T> T served(String closed, Function<TestMateu, T> asked) throws Exception {
    var alone = ALONE.get(closed);
    if (alone != null) {
      SpecsDir.write(
          specs,
          Map.of(
              "routes.yaml",
              "type: Routes\nroutes:\n"
                  + "  - {route: '"
                  + alone
                  + "', access: {roles: [boss]}}\n"
                  + "  - {route: 'addressed-folders/:folder', viewModel: '"
                  + Folder.class.getName()
                  + "'}\n"));
      return over(asked);
    }
    var routes = new StringBuilder("type: Routes\nroutes:\n");
    var record =
        switch (closed) {
          case "one" -> "/7";
          case "edit" -> "/:id/edit";
          case "new" -> "/new";
          default -> "/:id";
        };
    for (var list : LISTS.values()) {
      if (list.getDeclaredAnnotation(UI.class) == null) {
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
    // the first of the two opens every record of its class
    for (var at :
        onlyItsList
            ? List.of("addressed-back/list")
            : List.of("addressed-front/list", "addressed-back/list")) {
      routes.append("  - {route: '" + at + "', viewModel: '" + Twice.class.getName() + "'}\n");
    }
    routes
        .append("  - {route: 'addressed-back/list")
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
    return over(asked);
  }

  /** A list that only menus open: one entry that opens the record is enough. */
  @ParameterizedTest(name = "{0} {1}: {2}")
  @CsvSource(
      delimiter = '|',
      value = {
        "front | | allowed",
        "front | front | refused",
        "front | elsewhere | allowed",
        "front back | back | allowed",
        "front back | front back | refused",
        "back boss | back | refused",
        "boss | | allowed",
      })
  void aListThatOnlyMenusOpen(String desks, String closed, String staff) throws Exception {
    var routes =
        new StringBuilder("type: Routes\nroutes:\n  - {route: other, viewModel: x.Other}\n");
    for (var desk : closed == null ? new String[0] : closed.split(" ")) {
      routes.append(
          "  - {route: 'addressed-" + desk + "-desk/rooms/:id', access: {roles: [boss]}}\n");
    }
    SpecsDir.write(specs, Map.of("routes.yaml", routes.toString()));
    var apps = Map.of("front", FrontDesk.class, "back", BackDesk.class, "boss", BossDesk.class);
    var uis = Stream.of(desks.split(" ")).map(apps::get).toArray(Class<?>[]::new);
    for (var how : List.of("save", "create", "delete")) {
      for (var where : List.of("state", "parameters", "initiatorState")) {
        for (var consumed : new String[] {"", "_empty", "/rooms", "/elsewhere", null}) {
          Map<String, Object> record = Map.of("id", "7", "name", "X");
          Map<String, Object> ticked = Map.of("crud_selected_items", List.of(record));
          var data = how.equals("delete") ? ticked : record;
          Map<String, Object> state = where.equals("state") ? data : Map.of();
          Map<String, Object> parameters =
              switch (where) {
                case "state" -> Map.of();
                case "parameters" -> data;
                default -> Map.of("initiatorState", data);
              };
          var c = JSON.createObjectNode().put("action", how).put("consumed", consumed);
          c.put("list", "menus").put("address", "/rooms");
          c.set("state", JSON.valueToTree(state));
          c.set("parameters", JSON.valueToTree(parameters));
          var answers =
              SpecsDir.over(
                  specs,
                  cl -> {
                    try (var mateu = TestMateu.withUis(uis)) {
                      return List.of(ask(mateu, c, "boss"), ask(mateu, c, "staff"));
                    }
                  });
          if (answers.get(0).did().isEmpty()) {
            assertThat(answers.get(1).did()).isEmpty(); // nothing reads the ticked rows there
            continue;
          }
          var expected = staff.equals("refused") ? new Answer(true, false, "") : answers.get(0);
          assertThat(answers.get(0).refused()).isFalse();
          assertThat(answers.get(1)).as("%s %s %s", how, where, consumed).isEqualTo(expected);
        }
      }
    }
  }

  /** What the application serves. */
  private Class<?>[] uis = {
    Street.class,
    Rooms.class,
    Drawer.class,
    Inline.class,
    Typed.class,
    Loose.class,
    ByHand.class,
    Numbers.class,
    Page.class,
    Closed.class,
    People.class,
    FrontDesk.class,
    Desk.class,
  };

  private boolean onlyItsList;

  private void only(Class<?>... lists) {
    onlyItsList = true;
    uis = Stream.concat(Stream.of(lists), Stream.of(Desk.class)).toArray(Class<?>[]::new);
  }

  /**
   * One list that opens the record is enough, and most of the lists here are of the same class. A
   * case that names the class of the record is of its own list only. Without this they fail: which
   * list the request says does not count there, only whether some list opens the record.
   */
  private void onlyFor(JsonNode c) {
    if (sentToTheRecord(c)) {
      only(LISTS.get(c.get("list").asText()));
    }
  }

  /** A button inside the record is sent to the record's own class. */
  private static boolean sentToTheRecord(JsonNode c) {
    return c.has("entity") || c.path("action").asText("").startsWith("nested-form-action-");
  }

  private <T> T over(Function<TestMateu, T> asked) throws Exception {
    return SpecsDir.over(
        specs,
        cl -> {
          try (var mateu = TestMateu.withUis(uis)) {
            return asked.apply(mateu);
          }
        });
  }

  @SuppressWarnings("unchecked")
  private static Answer ask(TestMateu mateu, JsonNode c, String who) {
    var type = LISTS.get(c.get("list").asText());
    var list = addressOf(type);
    // a browser under a base path sends the address without it
    var base = type == Mounted.class ? SHOP : c.path("mount").asText("");
    var sent =
        c.path("address").asText((c.has("mount") ? "" : base) + list + c.path("under").asText(""));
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
                      .route(
                          c.path("address").isNull()
                              ? null
                              : c.has("mount") ? sent : sent.substring(base.length()))
                      .consumedRoute(
                          c.path("consumed").isNull() ? null : c.path("consumed").asText(list))
                      .serverSideType(sentToTheRecord(c) ? Room.class.getName() : type.getName())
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
    onlyFor(c);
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
    for (var consumed : new String[] {"", "_empty", "/addressed-elsewhere", null}) {
      var varied = ((com.fasterxml.jackson.databind.node.ObjectNode) c.deepCopy());
      varied.put("consumed", consumed);
      var again =
          served(closed, mateu -> List.of(ask(mateu, varied, "boss"), ask(mateu, varied, "staff")));
      if (c.get("staff").asText().equals("allowed")) {
        assertThat(again.get(1)).as("consumed %s", consumed).isEqualTo(again.get(0));
      } else {
        assertThat(again.get(1).shows()).as("consumed %s", consumed).isFalse();
        assertThat(again.get(1).did()).as("consumed %s", consumed).doesNotContain("7");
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

  /** The record is the one the form names, whatever else its page says of itself. */
  @ParameterizedTest
  @ValueSource(strings = {"rooms", "drawer", "byhand"})
  void aSaveWithNoRouteIsOfTheRecordItsFormNames(String list) throws Exception {
    for (var said : List.of("7", "8", "")) {
      for (var page : List.of("", "/addressed", "/addressed/8", "/elsewhere")) {
        Map<String, Object> form =
            Map.of("id", "7", "name", "X", "_recordId", said, "_pageRoute", page);
        for (var where : List.of("componentState", "parameters")) {
          for (var route : new String[] {"", null}) {
            var rq =
                RunActionRqDto.builder()
                    .route(route)
                    .consumedRoute(route)
                    .serverSideType(LISTS.get(list).getName())
                    .actionId("save")
                    .componentState(where.equals("componentState") ? form : Map.of())
                    .parameters(
                        where.equals("parameters") ? Map.of("initiatorState", form) : Map.of())
                    .initiatorComponentId("x")
                    .build();
            DID.clear();
            try {
              served("closed", mateu -> sent(mateu, rq, "staff"));
            } catch (IllegalStateException refused) {
              assertThat(MateuForbiddenException.find(refused)).as("%s", refused).isNotNull();
            }
            assertThat(DID).as("%s %s %s %s", said, page, where, route).isEmpty();
          }
        }
      }
    }
  }

  /** The button of a form inside the record's, sent to its class from another address. */
  @ParameterizedTest
  @ValueSource(booleans = {true, false})
  void aButtonInsideTheRecordIsOfTheRecordItsPageSays(boolean inATab) throws Exception {
    only(Rooms.class);
    var state =
        new java.util.HashMap<String, Object>(
            Map.of("id", "7", "name", "X", "_recordId", "7", "_pageRoute", "/addressed"));
    if (inATab) {
      state.put("_embeddedMediator", "1");
    }
    var rq =
        RunActionRqDto.builder()
            .route("")
            .consumedRoute("")
            .serverSideType(Room.class.getName())
            .actionId("nested-form-action-extra-accept")
            .componentState(state)
            .parameters(Map.of())
            .initiatorComponentId("x")
            .build();
    DID.clear();
    served("closed", mateu -> sent(mateu, rq, "boss"));
    assertThat(DID).containsExactly("accept");
    DID.clear();
    org.assertj.core.api.Assertions.assertThatThrownBy(
            () -> served("closed", mateu -> sent(mateu, rq, "staff")))
        .satisfies(refused -> assertThat(MateuForbiddenException.find(refused)).isNotNull());
    assertThat(DID).isEmpty();
  }

  /** The record is in two lists, and one that they may open shows it. */
  @Test
  void aMethodOfARecordThatAnotherListOpensRuns() throws Exception {
    only(Rooms.class, Page.class);
    var c = JSON.createObjectNode().put("list", "rooms").put("action", "ring").put("entity", true);
    c.putObject("state").put("id", "7");
    assertThat(served("closed", mateu -> ask(mateu, c, "staff")).did()).isEqualTo("ring");
  }

  @Test
  void aCreateOverMcpGoesByTheAddressForIt() throws Exception {
    Map<String, Object> form = Map.of("id", "5", "name", "X");
    for (var route : List.of("addressed-typed/new", "addressed-typed")) {
      assertThat(overMcp("new", "boss", route, "create", form)).containsExactly("save 5");
      assertThat(overMcp("new", "staff", route, "create", form)).isEmpty();
    }
  }

  /** The list that only the menu of an app shows. */
  @Test
  void anAgentOpensNoMoreThanTheCaller() throws Exception {
    Map<String, Object> form = Map.of("id", "7", "name", "X");
    var at = "addressed-front-desk/rooms";
    for (var how : List.of("save", "delete")) {
      Map<String, Object> state =
          how.equals("save") ? form : Map.of("crud_selected_items", List.of(form));
      var route = how.equals("save") ? at + "/7/edit" : at;
      assertThat(overMcp("menu", "boss", route, how, state)).containsExactly(how + " 7");
      assertThat(overMcp("menu", "staff", route, how, state)).isEmpty();
    }
  }

  private List<String> overMcp(
      String closed, String who, String route, String action, Map<String, Object> state)
      throws Exception {
    DID.clear();
    served(
        closed,
        mateu -> {
          io.mateu.core.application.mcp.McpService.HttpRequestFactory requests =
              rq -> {
                var request = new FakeHttpRequest(rq).withAttribute("baseUrl", "");
                request.withPrincipal(
                    new io.mateu.core.infra.security.AuthenticatedPrincipal(
                        CallerIdentity.withRoles(who, List.of(who))));
                return request;
              };
          try {
            new io.mateu.core.application.mcp.McpService(mateu.service(), JSON)
                .runAction(route, action, state, "", requests);
          } catch (RuntimeException refused) {
            assertThat(who).as("%s", refused).isEqualTo("staff");
          }
          return null;
        });
    return List.copyOf(DID);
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
    return sent(mateu, rq, who);
  }

  private static String sent(TestMateu mateu, RunActionRqDto rq, String who) {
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
