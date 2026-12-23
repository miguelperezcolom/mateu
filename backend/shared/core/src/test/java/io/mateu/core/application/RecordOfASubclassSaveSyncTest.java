package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** A crud whose store answers records of classes that extend the one it declares. */
class RecordOfASubclassSaveSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().registerModule(new JavaTimeModule());

  public static class Beast implements Identifiable {
    public String id;
    public String name;

    @Override
    public String id() {
      return id;
    }
  }

  public static class Wolf extends Beast {
    public String pack = "no pack";
  }

  /** Nobody uses it: it takes the place of nothing. */
  @UI("/bears")
  public static class Bear extends Beast {}

  public interface Shape extends Identifiable {
    String name();
  }

  public record Round(String id, String name, int radius) implements Shape {}

  static final List<Object> SAVED = new ArrayList<>();

  static Object stored;

  @SuppressWarnings("unchecked")
  private static <T extends Identifiable> CrudStore<T> store() {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return stored != null && ((T) stored).id().equals(id)
            ? Optional.of((T) stored)
            : Optional.empty();
      }

      @Override
      public String save(T entity) {
        SAVED.add(entity);
        return entity.id();
      }

      @Override
      public List<T> findAll() {
        return stored == null ? List.of() : List.of((T) stored);
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  @UI("/beasts")
  @InlineEditing
  public static class Beasts extends AutoCrud<Beast> {
    @Override
    public CrudStore<Beast> store() {
      return RecordOfASubclassSaveSyncTest.store();
    }
  }

  @UI("/shapes")
  public static class Shapes extends AutoCrud<Shape> {
    @Override
    public CrudStore<Shape> store() {
      return RecordOfASubclassSaveSyncTest.store();
    }
  }

  /** {@code fixed} is locked and {@code hid} hidden by its file, and its list is about both. */
  public static class About {
    public String open;
    public String fixed = "server";
    public String hid = "kept";
    public AboutRows rows;

    @Button
    public Message store() {
      return new Message("fixed=" + fixed + "; hid=" + hid + ".");
    }
  }

  public static class AboutRow implements Identifiable {
    public String id;
    public String fixed;
    public String hid;

    @Override
    public String id() {
      return id;
    }
  }

  public static class AboutRows extends AutoCrud<AboutRow> {
    @Override
    public CrudStore<AboutRow> store() {
      return RecordOfASubclassSaveSyncTest.store();
    }
  }

  @TempDir Path dir;

  @BeforeEach
  void forget() {
    SAVED.clear();
    stored = null;
    io.mateu.core.application.runaction.PartialRegistry.instance().reset();
    io.mateu.core.infra.security.ClientLockedFields.reset();
  }

  private static Map<String, String> queryOf(String route) {
    var out = new java.util.HashMap<String, String>();
    if (route.contains("?")) {
      for (var said : route.split("[?]")[1].split("&")) {
        out.put(said.split("=")[0], said.split("=")[1]);
      }
    }
    return out;
  }

  private static JsonNode ask(
      TestMateu mateu,
      String route,
      Class<?> type,
      String action,
      JsonNode state,
      Map<String, Object> parameters) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute("/" + route.split("[/?]")[1])
                .serverSideType(type.getName())
                .actionId(action)
                .initiatorComponentId("x")
                .componentState(JSON.convertValue(state, Map.class))
                .parameters(parameters)
                .build(),
            TestIdentities.headersWithRoles("staff"),
            queryOf(route)));
  }

  private static ObjectNode stateOf(JsonNode form) {
    var state = JSON.createObjectNode();
    for (var one : form.findValues("initialData")) {
      if (one.isObject() && one.has("name")) {
        state.setAll((ObjectNode) one.deepCopy());
      }
    }
    assertTrue(state.has("name"), form.toString());
    return state;
  }

  private static Wolf wolf() {
    var wolf = new Wolf();
    wolf.id = "1";
    wolf.name = "grey";
    wolf.pack = "north";
    return wolf;
  }

  @Test
  void anEditedRecordKeepsItsClass() {
    stored = wolf();
    try (var mateu = TestMateu.withUis(Beasts.class)) {
      var none = JSON.createObjectNode();
      var state = stateOf(ask(mateu, "/beasts/1/edit", Beasts.class, "", none, Map.of()));
      state.put("name", "white");
      var answer = ask(mateu, "/beasts/1/edit", Beasts.class, "save", state, Map.of());
      assertEquals(1, SAVED.size(), answer.toString());
      var saved = assertInstanceOf(Wolf.class, SAVED.get(0));
      assertEquals("white/north", saved.name + "/" + saved.pack);
    }
  }

  @Test
  void aRowEditedInTheGridKeepsItsClass() {
    stored = wolf();
    try (var mateu = TestMateu.withUis(Beasts.class)) {
      var answer =
          ask(
              mateu,
              "/beasts",
              Beasts.class,
              "update-row",
              JSON.createObjectNode(),
              Map.of("_editedRow", Map.of("id", "1", "name", "white")));
      assertEquals(1, SAVED.size(), answer.toString());
      var saved = assertInstanceOf(Wolf.class, SAVED.get(0));
      assertEquals("white/north", saved.name + "/" + saved.pack);
    }
  }

  @Test
  void aNewRecordIsOfTheClassTheCrudDeclares() {
    try (var mateu = TestMateu.withUis(Beasts.class)) {
      var state = JSON.createObjectNode().put("id", "2").put("name", "new").put("pack", "north");
      state.put("_class", Wolf.class.getName()).put("serverSideType", Wolf.class.getName());
      var answer = ask(mateu, "/beasts/new", Beasts.class, "create", state, Map.of());
      assertEquals(1, SAVED.size(), answer.toString());
      assertEquals(Beast.class, SAVED.get(0).getClass());
    }
  }

  @Test
  void aRecordBehindAnInterfaceKeepsItsClass() {
    stored = new Round("1", "wheel", 7);
    try (var mateu = TestMateu.withUis(Shapes.class)) {
      var none = JSON.createObjectNode();
      var state = stateOf(ask(mateu, "/shapes/1/edit", Shapes.class, "", none, Map.of()));
      state.put("name", "big wheel");
      var answer = ask(mateu, "/shapes/1/edit", Shapes.class, "save", state, Map.of());
      assertEquals(1, SAVED.size(), answer.toString());
      assertEquals(new Round("1", "big wheel", 7), SAVED.get(0));
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"/its-fixed/forged", "/its-hid/forged", "/its?fixed=forged&hid=forged"})
  void theAddressDoesNotReplaceWhatTheClassOfThePageSays(String route) {
    SpecsDir.write(
        dir,
        Map.of(
            "routes.yaml",
            "type: Routes\nroutes:\n"
                + List.of("its-fixed/:fixed", "its-hid/:hid", "its").stream()
                    .map(
                        r ->
                            "  - {route: '"
                                + r
                                + "', viewModel: '"
                                + About.class.getName()
                                + "', layout: its-page.yaml}\n")
                    .reduce("", String::concat),
            "its-page.yaml",
            "layout:\n  type: VerticalLayout\n  content:\n"
                + "    - {type: FormField, id: open, dataType: string}\n"
                + "    - {type: FormField, id: fixed, dataType: string,"
                + " readOnlyUnless: {roles: [boss]}}\n"
                + "    - {type: FormField, id: hid, dataType: string, eyesOnly: {roles: [boss]}}\n"));
    SpecsDir.over(
        dir,
        cl -> {
          try (var mateu = TestMateu.withUis(Beasts.class)) {
            var state = JSON.createObjectNode().put("fixed", "forged").put("hid", "forged");
            var answer = ask(mateu, route, About.class, "store", state, Map.of());
            assertTrue(answer.toString().contains("fixed=server; hid=kept."), answer.toString());
          }
          return null;
        });
  }
}
