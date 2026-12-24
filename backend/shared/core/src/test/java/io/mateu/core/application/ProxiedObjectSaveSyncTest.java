package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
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
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.hibernate.proxy.HibernateProxy;
import org.hibernate.proxy.pojo.bytebuddy.ByteBuddyProxyFactory;
import org.hibernate.proxy.pojo.bytebuddy.ByteBuddyProxyHelper;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.cglib.proxy.Enhancer;
import org.springframework.cglib.proxy.InvocationHandler;

/**
 * What a store answers may be of a class a library made: Hibernate's lazy proxy, whose own fields
 * are empty, or a Spring CGLIB one. The files and the roles of the real class hold for it, and a
 * save keeps what the user was not shown.
 */
class ProxiedObjectSaveSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().registerModule(new JavaTimeModule());

  public static class Line implements Identifiable {
    private String id;
    @JsonIgnore private String inner;
    private String open;
    private String own = "own-new";
    private String fixed = "fixed-new";

    public Line() {}

    static <T extends Line> T of(T one, String id) {
      one.setId(id);
      one.setOpen("o" + id);
      one.setOwn("own-" + id);
      one.setFixed("fixed-" + id);
      one.setInner("inner-" + id);
      return one;
    }

    public String getInner() {
      return inner;
    }

    public void setInner(String inner) {
      this.inner = inner;
    }

    @Override
    public String id() {
      return getId();
    }

    public String getId() {
      return id;
    }

    public void setId(String id) {
      this.id = id;
    }

    public String getOpen() {
      return open;
    }

    public void setOpen(String open) {
      this.open = open;
    }

    public String getOwn() {
      return own;
    }

    public void setOwn(String own) {
      this.own = own;
    }

    public String getFixed() {
      return fixed;
    }

    public void setFixed(String fixed) {
      this.fixed = fixed;
    }

    String said() {
      return getId() + ":" + getOpen() + "/" + getOwn() + "/" + getFixed();
    }
  }

  public static class RoledLine implements Identifiable {
    private String id;
    private String open;

    @EyesOnly(roles = "boss")
    private String own = "own-new";

    @ReadOnlyUnless(roles = "boss")
    private String fixed = "fixed-new";

    static RoledLine of(String id) {
      var one = new RoledLine();
      one.setId(id);
      one.setOpen("o" + id);
      one.setOwn("own-" + id);
      one.setFixed("fixed-" + id);
      return one;
    }

    @Override
    public String id() {
      return getId();
    }

    public String getId() {
      return id;
    }

    public void setId(String id) {
      this.id = id;
    }

    public String getOpen() {
      return open;
    }

    public void setOpen(String open) {
      this.open = open;
    }

    public String getOwn() {
      return own;
    }

    public void setOwn(String own) {
      this.own = own;
    }

    public String getFixed() {
      return fixed;
    }

    public void setFixed(String fixed) {
      this.fixed = fixed;
    }

    String said() {
      return getId() + ":" + getOpen() + "/" + getOwn() + "/" + getFixed();
    }
  }

  /** Nothing in it is anybody's to be told, nor says which one it is. */
  public static class Note {
    private String open;
    private int count;

    static Note of(String open, int count) {
      var one = new Note();
      one.setOpen(open);
      one.setCount(count);
      return one;
    }

    public String getOpen() {
      return open;
    }

    public void setOpen(String open) {
      this.open = open;
    }

    public int getCount() {
      return count;
    }

    public void setCount(int count) {
      this.count = count;
    }

    String said() {
      return getOpen() + "/" + getCount();
    }
  }

  static String by;

  /** {@code real} as a library hands it over. */
  @SuppressWarnings("unchecked")
  private static <T> T proxied(T real) {
    var type = real.getClass();
    try {
      if (by.equals("hibernate")) {
        var state = new org.hibernate.bytecode.internal.bytebuddy.ByteBuddyState();
        var factory = new ByteBuddyProxyFactory(new ByteBuddyProxyHelper(state));
        factory.postInstantiate(
            type.getName(), type, Set.of(HibernateProxy.class), null, null, null);
        var proxy = factory.getProxy("1", null);
        proxy.getHibernateLazyInitializer().setImplementation(real);
        assertNotEquals(type, proxy.getClass());
        return (T) proxy;
      }
      var enhancer = new Enhancer();
      enhancer.setSuperclass(type);
      enhancer.setCallback(
          (InvocationHandler) (self, method, arguments) -> method.invoke(real, arguments));
      var proxy = enhancer.create();
      assertTrue(proxy.getClass().getName().contains("$$"), proxy.getClass().getName());
      return (T) proxy;
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  public static class Order implements Identifiable {
    private String id = "1";
    private String name = "one";
    private Line held = proxied(Line.of(new Line(), "7"));
    private List<Line> lines =
        new ArrayList<>(
            List.of(proxied(Line.of(new Line(), "1")), proxied(Line.of(new Line(), "2"))));
    private RoledLine roled = proxied(RoledLine.of("8"));
    private List<Note> notes =
        new ArrayList<>(
            List.of(proxied(Note.of("a", 1)), proxied(Note.of("b", 2)), proxied(Note.of("c", 3))));

    @Override
    public String id() {
      return id;
    }

    public String getId() {
      return id;
    }

    public void setId(String id) {
      this.id = id;
    }

    public String getName() {
      return name;
    }

    public void setName(String name) {
      this.name = name;
    }

    public Line getHeld() {
      return held;
    }

    public void setHeld(Line held) {
      this.held = held;
    }

    public List<Line> getLines() {
      return lines;
    }

    public void setLines(List<Line> lines) {
      this.lines = lines;
    }

    public List<Note> getNotes() {
      return notes;
    }

    public void setNotes(List<Note> notes) {
      this.notes = notes;
    }

    public RoledLine getRoled() {
      return roled;
    }

    public void setRoled(RoledLine roled) {
      this.roled = roled;
    }
  }

  static final List<Object> SAVED = new ArrayList<>();

  private static <T extends Identifiable> CrudStore<T> store(java.util.function.Supplier<T> one) {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return Optional.of(one.get());
      }

      @Override
      public String save(T entity) {
        SAVED.add(entity);
        return entity.id();
      }

      @Override
      public List<T> findAll() {
        return List.of(one.get());
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  @UI("/orders")
  public static class Orders extends AutoCrud<Order> {
    @Override
    public CrudStore<Order> store() {
      return ProxiedObjectSaveSyncTest.store(Order::new);
    }
  }

  /** The record itself is one. */
  @UI("/loose")
  public static class Loose extends AutoCrud<Line> {
    @Override
    public CrudStore<Line> store() {
      return ProxiedObjectSaveSyncTest.store(() -> proxied(Line.of(new Line(), "1")));
    }
  }

  @UI("/loose-roled")
  public static class LooseRoled extends AutoCrud<RoledLine> {
    @Override
    public CrudStore<RoledLine> store() {
      return ProxiedObjectSaveSyncTest.store(() -> proxied(RoledLine.of("1")));
    }
  }

  @TempDir Path dir;

  private static JsonNode ask(
      TestMateu mateu, String role, String route, Class<?> type, String action, JsonNode state) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute("/" + route.split("/")[1])
                .serverSideType(type.getName())
                .actionId(action)
                .initiatorComponentId("x")
                .componentState(JSON.convertValue(state, Map.class))
                .parameters(Map.of())
                .build(),
            TestIdentities.headersWithRoles(role)));
  }

  private static ObjectNode form(TestMateu mateu, String role, String at, Class<?> type) {
    var list = ask(mateu, role, at, type, "search", JSON.createObjectNode().put("size", 10));
    var form = ask(mateu, role, at + "/1/edit", type, "", JSON.createObjectNode());
    if (role.equals("staff")) {
      assertTrue(!list.toString().contains("own-"), "the list: " + list);
      assertTrue(!form.toString().contains("own-"), "the form: " + form);
    } else {
      assertTrue(form.toString().contains("own-"), "the boss's form: " + form);
    }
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

  private static void change(JsonNode one) {
    ((ObjectNode) one).put("open", "changed").put("own", "forged").put("fixed", "forged");
  }

  @ParameterizedTest
  @CsvSource({"hibernate,staff", "hibernate,boss", "spring,staff", "spring,boss"})
  void whatALibraryMadeKeepsTheRulesOfItsClass(String library, String role) {
    by = library;
    io.mateu.core.application.runaction.PartialRegistry.instance().reset();
    io.mateu.core.infra.security.ClientLockedFields.reset();
    SpecsDir.write(
        dir,
        Map.of(
            "line.yaml",
            "viewModel: '"
                + Line.class.getName()
                + "'\nlayout:\n  type: VerticalLayout\n  content:\n"
                + "    - {type: FormField, id: open, dataType: string}\n"
                + "    - {type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}\n"
                + "    - {type: FormField, id: fixed, dataType: string, readOnlyUnless: {roles:"
                + " [boss]}}\n"));
    var staff = role.equals("staff");
    SpecsDir.over(
        dir,
        cl -> {
          try (var mateu = TestMateu.withUis(Orders.class, Loose.class, LooseRoled.class)) {
            // untouched, and with what they may change changed
            for (var changes : List.of(false, true)) {
              SAVED.clear();
              var state = form(mateu, role, "/orders", Orders.class);
              if (changes) {
                new ArrayList<>(List.of(JSON.convertValue(state, Map.class).keySet().toArray()))
                    .stream()
                        .map(name -> (String) name)
                        .filter(name -> name.contains("-"))
                        .forEach(state::remove);
                change(state.get("held"));
                change(state.get("roled"));
                state.get("lines").forEach(ProxiedObjectSaveSyncTest::change);
                // one gone and another changed, which nothing tells apart: it is not refused
                ((com.fasterxml.jackson.databind.node.ArrayNode) state.get("notes")).remove(0);
                ((ObjectNode) state.get("notes").get(0)).put("open", "changed");
              }
              var answer = ask(mateu, role, "/orders/1/edit", Orders.class, "save", state);
              assertEquals(1, SAVED.size(), answer.toString());
              var saved = (Order) SAVED.get(0);
              assertEquals(said("7", changes, staff), saved.getHeld().said());
              assertEquals(said("8", changes, staff), saved.getRoled().said());
              assertEquals(
                  changes ? List.of("changed/2", "c/3") : List.of("a/1", "b/2", "c/3"),
                  saved.getNotes().stream().map(Note::said).toList());
              for (var one :
                  List.of(
                      saved.getHeld(),
                      saved.getRoled(),
                      saved.getLines().get(0),
                      saved.getNotes().get(0))) {
                assertTrue(
                    List.of(Line.class, RoledLine.class, Note.class).contains(one.getClass()),
                    one.getClass().getName());
              }
              assertEquals(
                  List.of(said("1", changes, staff), said("2", changes, staff)),
                  saved.getLines().stream().map(Line::said).toList());

              for (var type : List.of(Loose.class, LooseRoled.class)) {
                SAVED.clear();
                var at = type == Loose.class ? "/loose" : "/loose-roled";
                var one = form(mateu, role, at, type);
                if (changes) {
                  change(one);
                }
                answer = ask(mateu, role, at + "/1/edit", type, "save", one);
                assertEquals(1, SAVED.size(), answer.toString());
                assertEquals(
                    said("1", changes, staff),
                    SAVED.get(0) instanceof Line line
                        ? line.said() + (line.getInner().equals("inner-1") ? "" : " " + line.inner)
                        : ((RoledLine) SAVED.get(0)).said(),
                    at);
              }
            }
            return null;
          }
        });
  }

  private static String said(String id, boolean changes, boolean staff) {
    return id
        + ":"
        + (changes ? "changed" : "o" + id)
        + (changes && !staff ? "/forged/forged" : "/own-" + id + "/fixed-" + id);
  }

  /** Nothing says who sees what: they are listed, opened and saved as any other. */
  @ParameterizedTest
  @CsvSource({"hibernate", "spring"})
  void whatALibraryMadeIsServedWithNoRulesToo(String library) {
    by = library;
    io.mateu.core.application.runaction.PartialRegistry.instance().reset();
    io.mateu.core.infra.security.ClientLockedFields.reset();
    try (var mateu = TestMateu.withUis(Orders.class, Loose.class)) {
      for (var type : List.of(Orders.class, Loose.class)) {
        var at = type == Orders.class ? "/orders" : "/loose";
        var list = ask(mateu, "boss", at, type, "search", JSON.createObjectNode().put("size", 10));
        assertTrue(!list.toString().contains("went wrong"), list.toString());
        assertTrue(list.toString().contains(type == Orders.class ? "one" : "own-1"), "" + list);
        var state = form(mateu, "boss", at, type);
        SAVED.clear();
        var answer = ask(mateu, "boss", at + "/1/edit", type, "save", state);
        assertEquals(1, SAVED.size(), answer.toString());
        var line = type == Loose.class ? (Line) SAVED.get(0) : ((Order) SAVED.get(0)).getHeld();
        assertEquals(
            type == Loose.class ? "1:o1/own-1/fixed-1" : "7:o7/own-7/fixed-7", line.said());
      }
    }
  }
}
