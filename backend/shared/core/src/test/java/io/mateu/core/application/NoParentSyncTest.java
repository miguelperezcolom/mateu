package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.EmbeddedView;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.PostHydrationHandler;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * The Java half of {@code conformance/lists-in-tabs/no-parent.json}: a list whose page gives it an
 * empty parent is empty, and its store is not asked.
 */
class NoParentSyncTest {

  static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();
  static final JsonNode SPEC = spec();
  static final List<List<String>> ASKED = new CopyOnWriteArrayList<>();

  public static class Row implements Identifiable {
    public String id = "";

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/np/rows")
  public static class Rows extends AutoCrud<Row> {
    public String bookingId;
    public String category;
    public long num;

    @Override
    public CrudStore<Row> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Row> findById(String id) {
          return Optional.empty();
        }

        @Override
        public List<Row> findAll() {
          ASKED.add(List.of(String.valueOf(bookingId), String.valueOf(num)));
          return List.of();
        }

        @Override
        public String save(Row entity) {
          ASKED.add(List.of("save"));
          return "";
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {
          ASKED.add(List.of("delete"));
        }
      };
    }
  }

  public static class ByPath {
    @ReadOnly public String bookingId;
    @Subresource public Rows list;
  }

  public static class Nobody {
    @ReadOnly public String bookingId;
    @Subresource public Rows list;
  }

  public static class Concealed {
    @Hidden public String bookingId;
    @Subresource public Rows list;
  }

  public static class Pick {
    public String bookingId;
    @Subresource public Rows list;
  }

  public static class Own {
    @ReadOnly public String title;
    @Subresource public Rows list;
  }

  public static class Two {
    @ReadOnly public String bookingId = "A";
    @ReadOnly public String category;
    @Subresource public Rows list;
  }

  public static class ByCode implements PostHydrationHandler {
    @ReadOnly public String bookingId;
    public Rows list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      list = new Rows();
      list.bookingId = "A";
    }
  }

  public static class SubCode implements PostHydrationHandler {
    @ReadOnly public String bookingId;
    @Subresource public Rows list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      list = new Rows();
      list.bookingId = "A";
    }
  }

  public static class HeldFilter implements PostHydrationHandler {
    @ReadOnly public String bookingId;
    public Rows list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      list = new Rows();
      list.bookingId = bookingId;
      list.category = "OPEN";
    }
  }

  public static class SubFilter implements PostHydrationHandler {
    @ReadOnly public String bookingId;
    @Subresource public Rows list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      list = new Rows();
      list.category = "OPEN";
    }
  }

  public static class DeclaredEmpty {
    @ReadOnly public String ref;
    @ReadOnly public String category = "OPEN";

    @Subresource(context = "bookingId=ref")
    public Rows list;
  }

  public static class DeclaredParent {
    @ReadOnly public String ref = "A";
    @ReadOnly public String category;

    @Subresource(context = "bookingId=ref")
    public Rows list;
  }

  public static class Unsaved implements Identifiable {
    public String id;
    @ReadOnly public String category = "C";

    @Subresource(context = "bookingId=id")
    public Rows list;

    @Override
    public String id() {
      return id;
    }
  }

  public static class ByCategory extends AutoCrud<Unsaved> {
    public String category;

    @Override
    public CrudStore<Unsaved> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Unsaved> findById(String id) {
          return Optional.empty();
        }

        @Override
        public List<Unsaved> findAll() {
          return List.of();
        }

        @Override
        public String save(Unsaved entity) {
          return entity.id;
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  static Dialog shown(String bookingId) {
    return shown(bookingId, null);
  }

  static Dialog shown(String bookingId, String category) {
    var rows = new Rows();
    rows.bookingId = bookingId;
    rows.category = category;
    return Dialog.builder().headerTitle("Rows").content(new EmbeddedView(rows)).build();
  }

  public static class InDialog {
    @ReadOnly public String bookingId;

    @Button
    public Dialog show() {
      return shown(bookingId);
    }
  }

  public static class Handed {
    @ReadOnly public String ref = "A";
    @ReadOnly public String category;

    @Button
    public Dialog show() {
      return shown(ref);
    }
  }

  public static class HandedNew {
    @ReadOnly public String ref = "A";
    @ReadOnly public String category = "NEW";

    @Button
    public Dialog show() {
      return shown(ref);
    }
  }

  public static class Constant {
    @ReadOnly public String bookingId;
    @ReadOnly public String fixed;
    public String note;

    @Button
    public Dialog show() {
      return shown(bookingId, "OPEN");
    }
  }

  public static class Order implements Identifiable {
    public String id = "";
    public String category;

    @Override
    public String id() {
      return id;
    }

    @ViewToolbarButton
    public Dialog show() {
      return shown(id);
    }
  }

  public static class Orders extends AutoCrud<Order> {
    @Override
    public CrudStore<Order> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Order> findById(String id) {
          return findAll().stream().filter(o -> o.id.equals(id)).findFirst();
        }

        @Override
        public List<Order> findAll() {
          var plain = new Order();
          plain.id = "A";
          var fresh = new Order();
          fresh.id = "B";
          fresh.category = "NEW";
          return List.of(plain, fresh);
        }

        @Override
        public String save(Order entity) {
          return entity.id;
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  public static class Trip implements Identifiable {
    public String id = "";
    @ReadOnly public String bookingId;

    @Override
    public String id() {
      return id;
    }

    @ViewToolbarButton
    public Dialog show() {
      return shown(bookingId);
    }
  }

  public static class Trips extends AutoCrud<Trip> {
    @Override
    public CrudStore<Trip> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Trip> findById(String id) {
          return findAll().stream().filter(t -> t.id.equals(id)).findFirst();
        }

        @Override
        public List<Trip> findAll() {
          var alone = new Trip();
          alone.id = "1";
          var booked = new Trip();
          booked.id = "2";
          booked.bookingId = "A";
          return List.of(alone, booked);
        }

        @Override
        public String save(Trip entity) {
          return entity.id;
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  public static class Zero {
    @ReadOnly public long num;
    @Subresource public Rows list;
  }

  public static class Booking implements Identifiable {
    public String id = "";
    @ReadOnly public String bookingId;
    @Subresource public Rows list;

    @Override
    public String id() {
      return id;
    }
  }

  public static class Records extends AutoCrud<Booking> {
    @Override
    public CrudStore<Booking> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Booking> findById(String id) {
          return findAll().stream().filter(b -> b.id.equals(id)).findFirst();
        }

        @Override
        public List<Booking> findAll() {
          var made = new Booking();
          made.id = "A";
          made.bookingId = "A";
          return List.of(made);
        }

        @Override
        public String save(Booking entity) {
          return entity.id;
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  static final Map<Class<?>, String> CRUDS =
      Map.of(
          Records.class, "/np/records",
          ByCategory.class, "/np/cats/C",
          Trips.class, "/np/record-dialog",
          Orders.class, "/np/orders");
  static final Map<String, Class<?>> PAGES = new LinkedHashMap<>();

  static {
    PAGES.put("path", ByPath.class);
    PAGES.put("nobody", Nobody.class);
    PAGES.put("hidden", Concealed.class);
    PAGES.put("pick", Pick.class);
    PAGES.put("own", Own.class);
    PAGES.put("two", Two.class);
    PAGES.put("code", ByCode.class);
    PAGES.put("sub-code", SubCode.class);
    PAGES.put("held-filter", HeldFilter.class);
    PAGES.put("sub-filter", SubFilter.class);
    PAGES.put("declared-empty", DeclaredEmpty.class);
    PAGES.put("declared", DeclaredParent.class);
    PAGES.put("dialog", InDialog.class);
    PAGES.put("handed", Handed.class);
    PAGES.put("handed-new", HandedNew.class);
    PAGES.put("constant", Constant.class);
    PAGES.put("orders", Orders.class);
    PAGES.put("record-dialog", Trips.class);
    PAGES.put("category", ByCategory.class);
    PAGES.put("zero", Zero.class);
    PAGES.put("records", Records.class);
  }

  public static class Routes implements RouteEntrySupplier {
    @Override
    public List<RouteEntry> routes() {
      var out = new ArrayList<RouteEntry>();
      PAGES.forEach((name, page) -> out.add(RouteEntry.of("np/" + name, page.getName())));
      out.add(RouteEntry.of("np/path/:bookingId", ByPath.class.getName()));
      out.add(RouteEntry.of("np/cats/:category", ByCategory.class.getName()));
      out.add(RouteEntry.of("np/dialog/:bookingId", InDialog.class.getName()));
      out.add(RouteEntry.of("np/zero/:num", Zero.class.getName()));
      return out;
    }
  }

  @BeforeEach
  void clear() {
    ASKED.clear();
  }

  static Stream<Arguments> cases() {
    // this line does not sign what a page says to its lists: a request that changes a read-only
    // field is believed
    return StreamSupport.stream(SPEC.path("cases").spliterator(), false)
        .filter(c -> !c.path("name").asText().equals("the same, in a read-only field"))
        .map(c -> Arguments.of(c.path("name").asText(), c));
  }

  @SuppressWarnings("unchecked")
  @ParameterizedTest(name = "{0}")
  @MethodSource("cases")
  void aListWithAnEmptyParentIsEmpty(String name, JsonNode c) {
    var types = new ArrayList<Class<?>>(PAGES.values());
    types.add(Rows.class);
    var mateu = TestMateu.withUisAndBeans(List.of(new Routes()), types.toArray(new Class<?>[0]));
    var type = PAGES.get(c.path("page").asText());
    var route = "/" + c.path("route").asText();
    var page =
        run(
            mateu,
            route,
            CRUDS.getOrDefault(type, route),
            type,
            "",
            null,
            JSON.convertValue(c.path("query"), Map.class));
    if (c.has("press")) {
      var first = page.path("fragments").path(0);
      var held = JSON.createObjectNode();
      for (var part : List.of(first.path("component").path("initialData"), first.path("state"))) {
        if (part instanceof ObjectNode values) {
          held.setAll(values);
        }
      }
      if (CRUDS.containsKey(type)) {
        held.put("_componentRoute", CRUDS.get(type));
      }
      if (c.path("state") instanceof ObjectNode changed) {
        held.setAll(changed);
      }
      page =
          run(mateu, route, CRUDS.getOrDefault(type, route), type, c.path("press").asText(), held);
    }
    var lists =
        all(page, "serverSideType", Rows.class.getName()).stream()
            .filter(n -> n.path("route").isTextual())
            .toList();
    var then = c.path("then").asText();
    if (then.equals("missing")) {
      var found = all(page, "type", "NotFound").get(0);
      SPEC.path("missing")
          .properties()
          .forEach(e -> assertThat(found.path(e.getKey())).isEqualTo(e.getValue()));
      assertThat(lists).isEmpty();
      return;
    }
    if (then.equals("closed")) {
      ASKED.clear();
      for (var shut : lists) {
        if (!shut.path("initialData").isObject()) {
          continue; // the shell inside the list's own component
        }
        var at = shut.path("route").asText();
        try {
          assertThat(
                  run(mateu, at, at, Rows.class, "search", (ObjectNode) shut.path("initialData"))
                      .path("fragments")
                      .path(0)
                      .at("/data/crud/page/content"))
              .isEmpty();
        } catch (io.mateu.core.application.security.MateuForbiddenException refused) {
          // as closed as an empty one
        }
      }
      assertThat(ASKED).isEmpty();
      return;
    }
    var island = lists.get(0);
    var state = (ObjectNode) island.path("initialData").deepCopy();
    state.putArray("crud_selected_items").addObject().put("id", "x");
    var at = island.path("route").asText();
    ASKED.clear();
    var answer = run(mateu, at, at, Rows.class, "search", state);
    if (!then.equals("empty") && !then.equals("new")) {
      assertThat(ASKED.get(0).get(then.equals("asks-number") ? 1 : 0))
          .isEqualTo(c.path("for").asText());
      return;
    }
    assertThat(answer.path("fragments").path(0).at("/data/crud/page/content")).isEmpty();
    // ...and once the list was drawn: what the client holds then is what that answer says
    // as a browser asks: its own address, without what it was drawn with
    var itself = at.split("\\?", 2)[0];
    var drawn =
        run(mateu, at, itself, Rows.class, "", (ObjectNode) island.path("initialData"))
            .path("fragments")
            .path(0);
    assertThat(drawn.path("component").path("serverSideType").asText())
        .isEqualTo(Rows.class.getName());
    state = JSON.createObjectNode();
    for (var part : List.of(drawn.path("component").path("initialData"), drawn.path("state"))) {
      if (part instanceof ObjectNode values) {
        state.setAll(values);
      }
    }
    state.putArray("crud_selected_items").addObject().put("id", "x");
    ASKED.clear();
    answer = run(mateu, at, itself, Rows.class, "search", state);
    assertThat(answer.path("fragments").path(0).at("/data/crud/page/content")).isEmpty();
    assertThat(
            run(mateu, at, itself, Rows.class, "delete", state)
                .path("messages")
                .path(0)
                .path("text")
                .asText())
        .isEqualTo(SPEC.path(then.equals("new") ? "new" : "nothing").asText());
    assertThat(ASKED).isEmpty();
  }

  private static JsonNode run(
      TestMateu mateu,
      String route,
      String consumed,
      Class<?> type,
      String action,
      ObjectNode state) {
    return run(mateu, route, consumed, type, action, state, null);
  }

  @SuppressWarnings("unchecked")
  private static JsonNode run(
      TestMateu mateu,
      String route,
      String consumed,
      Class<?> type,
      String action,
      ObjectNode state,
      Map<String, String> query) {
    return JSON.valueToTree(
        mateu.runWithQuery(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(consumed)
                .serverSideType(type.getName())
                .actionId(action)
                .initiatorComponentId("t")
                .componentState(state == null ? Map.of() : JSON.convertValue(state, Map.class))
                .parameters(Map.of())
                .build(),
            query == null ? Map.of() : query));
  }

  private static List<JsonNode> all(JsonNode node, String key, String value) {
    var out = new ArrayList<JsonNode>();
    if (value.equals(node.path(key).asText(null))) {
      out.add(node);
    }
    node.forEach(child -> out.addAll(all(child, key, value)));
    return out;
  }

  private static JsonNode spec() {
    var dir = Path.of("").toAbsolutePath();
    while (!dir.resolve("conformance/lists-in-tabs").toFile().isDirectory()) {
      dir = dir.getParent();
    }
    try {
      return JSON.readTree(dir.resolve("conformance/lists-in-tabs/no-parent.json").toFile());
    } catch (IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }
}
