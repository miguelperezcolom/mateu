package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.GroupBy;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.Timestamp;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.CustomComponent;
import io.mateu.uidl.data.Data;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.Grid;
import io.mateu.uidl.data.GridColumn;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * An object drawn as text, or handed over as it is to a component made in code, says to nobody what
 * they may not read of it, whether a class or a file says so.
 */
class ValuesAsTextSyncTest {

  private static final ObjectMapper JSON =
      new ObjectMapper().findAndRegisterModules().disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);

  public record Coded(String open, @EyesOnly(roles = "boss") String own) {}

  /** {@code own} is hidden by a file. */
  public record Filed(String open, String own) {}

  /** Its text is its author's. */
  public record Named(String open, @EyesOnly(roles = "boss") String own) {
    @Override
    public String toString() {
      return "NAMED " + open;
    }
  }

  @UI("/text-page")
  public static class TextPage {
    @Timestamp("At")
    public Coded at = new Coded("o1", "HUSH-1");

    @KPI public Filed figure = new Filed("o2", "HUSH-2");
    @KPI public Named named = new Named("o3", "HUSH-3");

    public Component rows =
        Grid.builder()
            .id("rows")
            .content(List.of(GridColumn.builder().id("open").label("Open").build()))
            .page(
                new Page<>(
                    "",
                    10,
                    0,
                    2,
                    List.of(new Coded("ROW1", "HUSH-4"), new Filed("ROW2", "HUSH-5"))))
            .build();

    @Button
    public Object dialog() {
      return Dialog.builder()
          .headerTitle("D")
          .initialData(new Coded("OPEN", "HUSH-6"))
          .content(new Text("t"))
          .build();
    }

    @Button
    public Object custom() {
      return Dialog.builder()
          .headerTitle("C")
          .content(new CustomComponent("my-thing", Map.of("one", new Filed("OPEN", "HUSH-7"))))
          .build();
    }

    @Button
    public Object data() {
      return new Data(Map.of("some", List.of(new Coded("OPEN", "HUSH-8"))));
    }
  }

  public static class Row {
    public String id;
    @GroupBy public Coded by;
    public Filed with;
    public Named named;

    static Row of(String id) {
      var row = new Row();
      row.id = id;
      row.by = new Coded("g" + id, "HUSH-by" + id);
      row.with = new Filed("w" + id, "HUSH-with" + id);
      row.named = new Named("n" + id, "HUSH-named" + id);
      return row;
    }
  }

  public interface Thing {}

  public record CodedThing(String open, @EyesOnly(roles = "boss") String own) implements Thing {}

  /** Only one of them hides something. */
  public record PlainThing(String open) implements Thing {}

  /** What declares nothing of what it holds, or holds it in something of the platform's. */
  @io.mateu.uidl.annotations.Summary(by = "any")
  public static class Loose implements io.mateu.uidl.interfaces.Identifiable {
    public String id;
    public Object any;
    @GroupBy public Thing thing;
    public java.util.Optional<Coded> maybe;
    public Map<String, Coded> keyed;
    public Map<Coded, String> named;
    public Coded[] some;

    static Loose of(String id) {
      var row = new Loose();
      row.id = id;
      row.any = new Coded("a" + id, "HUSH-any" + id);
      row.thing =
          id.equals("1") ? new PlainThing("t1") : new CodedThing("t" + id, "HUSH-thing" + id);
      row.maybe = java.util.Optional.of(new Coded("m" + id, "HUSH-maybe" + id));
      row.keyed = Map.of("k", new Coded("k" + id, "HUSH-keyed" + id));
      row.named = Map.of(new Coded("n" + id, "HUSH-named" + id), "v");
      row.some = new Coded[] {new Coded("s" + id, "HUSH-some" + id)};
      return row;
    }

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/text-event")
  public static class Events {
    public String name = "";

    @io.mateu.uidl.annotations.Button
    public Object tell() {
      return io.mateu.uidl.data.UICommand.dispatchEvent("told", new Coded("one", "HUSH-one"));
    }

    @io.mateu.uidl.annotations.Button
    public Object tellAll() {
      return List.of(
          io.mateu.uidl.data.UICommand.closeModal(
              "told",
              Map.of(
                  "list", List.of(new Coded("two", "HUSH-two")),
                  "opt", java.util.Optional.of(new Coded("three", "HUSH-three")))));
    }
  }

  static io.mateu.uidl.data.Pageable paged;

  @UI("/text-loose")
  public static class LooseCrud
      extends io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud<Loose> {
    @Override
    public boolean csvExportable() {
      return true;
    }

    @Override
    public io.mateu.uidl.interfaces.CrudStore<Loose> store() {
      return new io.mateu.uidl.interfaces.CrudStore<>() {
        @Override
        public java.util.Optional<Loose> findById(String id) {
          return java.util.Optional.of(Loose.of(id));
        }

        @Override
        public String save(Loose entity) {
          return entity.id;
        }

        @Override
        public List<Loose> findAll() {
          return List.of(Loose.of("1"), Loose.of("2"));
        }

        @Override
        public Page<Loose> find(String text, Loose filters, io.mateu.uidl.data.Pageable pageable) {
          paged = pageable;
          return io.mateu.uidl.interfaces.CrudStore.super.find(text, filters, pageable);
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  static SearchRequest asked;

  @UI("/text-rows")
  public static class Rows implements Listing<Row> {
    @Override
    public Class<Row> rowClass() {
      return Row.class;
    }

    @Override
    public boolean csvExportable() {
      return true;
    }

    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      asked = request;
      return new ListingData<>(new Page<Row>("", 10, 0, 2, List.of(Row.of("1"), Row.of("2"))));
    }
  }

  /** What the file of {@link Base} says is said of this page too, which has none. */
  public static class Base {
    public String open = "OPEN";
    public String own = "HUSH-9";
  }

  @UI("/text-below")
  public static class Below extends Base {}

  @TempDir Path dir;

  private JsonNode ask(
      String role, String route, Class<?> type, String action, Map<String, Object> state) {
    io.mateu.core.application.runaction.PartialRegistry.instance().reset();
    io.mateu.core.infra.security.ClientLockedFields.reset();
    SpecsDir.write(
        dir,
        Map.of(
            "filed.yaml",
            "viewModel: '"
                + Filed.class.getName()
                + "'\nlayout:\n  type: VerticalLayout\n  content:\n"
                + "    - {type: FormField, id: open, dataType: string}\n"
                + "    - {type: FormField, id: own, dataType: string, eyesOnly: {roles:"
                + " [boss]}}\n",
            "base.yaml",
            "viewModel: '"
                + Base.class.getName()
                + "'\nlayout:\n  type: VerticalLayout\n  content:\n"
                + "    - {type: FormField, id: open, dataType: string}\n"
                + "    - {type: FormField, id: own, dataType: string, eyesOnly: {roles:"
                + " [boss]}}\n"));
    return SpecsDir.over(
        dir,
        cl -> {
          try (var mateu =
              TestMateu.withUis(
                  TextPage.class, Rows.class, Below.class, LooseCrud.class, Events.class)) {
            return JSON.valueToTree(
                mateu.run(
                    RunActionRqDto.builder()
                        .route(route)
                        .consumedRoute("/" + route.split("/")[1])
                        .serverSideType(type.getName())
                        .actionId(action)
                        .initiatorComponentId("x")
                        .componentState(new HashMap<>(state))
                        .parameters(Map.of())
                        .build(),
                    TestIdentities.headersWithRoles(role)));
          }
        });
  }

  @ParameterizedTest
  @CsvSource({
    ",ROW1",
    ",ROW2",
    ",NAMED o3",
    "dialog,OPEN",
    "custom,OPEN",
    "data,OPEN",
  })
  void aPageSaysNothingHidden(String action, String shown) {
    var at = action == null ? "" : action;
    var staff = ask("staff", "/text-page", TextPage.class, at, Map.of()).toString();
    assertTrue(staff.contains(shown), staff);
    assertTrue(!staff.contains("HUSH"), staff);
    var boss = ask("boss", "/text-page", TextPage.class, at, Map.of()).toString();
    assertTrue(boss.contains(shown) && boss.contains("HUSH"), boss);
  }

  @ParameterizedTest
  @CsvSource({"staff", "boss"})
  void aListAndItsFileSayNothingHidden(String role) {
    var staff = role.equals("staff");
    var list = ask(role, "/text-rows", Rows.class, "search", Map.of("size", 10)).toString();
    assertTrue(list.contains("w1"), list);
    assertEquals(!staff, list.contains("HUSH"), list);
    var file = ask(role, "/text-rows", Rows.class, "export-csv", Map.of());
    var content =
        file.findValues("base64Content").stream()
            .filter(JsonNode::isTextual)
            .map(
                one -> new String(Base64.getDecoder().decode(one.asText()), StandardCharsets.UTF_8))
            .findFirst()
            .orElseThrow(() -> new AssertionError(file.toString()));
    assertTrue(content.contains("NAMED n1"), content);
    assertEquals(!staff, content.contains("HUSH"), content);
  }

  @ParameterizedTest
  @CsvSource({"staff", "boss"})
  void aPageHidesWhatTheFileOfItsParentHides(String role) {
    var page = ask(role, "/text-below", Below.class, "", Map.of()).toString();
    assertTrue(page.contains("OPEN"), page);
    assertEquals(role.equals("boss"), page.contains("HUSH"), page);
  }

  @ParameterizedTest
  @CsvSource({"staff", "boss"})
  void whatIsHeldInAnythingIsReadAsItIsAlone(String role) {
    var staff = role.equals("staff");
    var list = ask(role, "/text-loose", LooseCrud.class, "search", Map.of("size", 10)).toString();
    for (var shown : List.of("a1", "t1", "m1", "k1", "s1")) {
      assertTrue(list.contains("\"open\":\"" + shown + "\""), shown + ": " + list);
    }
    assertEquals(!staff, list.contains("HUSH"), list);
    assertTrue(paged.sort() == null || paged.sort().isEmpty(), "grouped: " + paged);
    var form = ask(role, "/text-loose/1/edit", LooseCrud.class, "", Map.of()).toString();
    assertEquals(!staff, form.contains("HUSH"), form);
    var file = ask(role, "/text-loose", LooseCrud.class, "export-csv", Map.of());
    var content =
        new String(
            Base64.getDecoder().decode(file.findValues("base64Content").get(0).asText()),
            StandardCharsets.UTF_8);
    // the column is there: what it holds is not
    assertTrue(content.startsWith("Id,Any,Thing,Maybe,Keyed,Named,Some"), content);
    assertEquals(!staff, content.contains("HUSH"), content);
  }

  @ParameterizedTest
  @CsvSource({"staff,tell,one", "boss,tell,one", "staff,tellAll,three", "boss,tellAll,three"})
  void anEventSaysWhatItsUserMayRead(String role, String action, String shown) {
    var answer = ask(role, "/text-event", Events.class, action, Map.of()).toString();
    assertTrue(answer.contains("\"open\":\"" + shown + "\""), answer);
    assertEquals(role.equals("boss"), answer.contains("HUSH"), answer);
  }

  /** A group is of the whole list: the page at hand does not tell what the others hold. */
  @ParameterizedTest
  @CsvSource({"0", "1"})
  void whatAnotherPageHoldsIsNotNamedInTheGroups(int page) {
    var list =
        ask("staff", "/text-loose", LooseCrud.class, "search", Map.of("size", 1, "page", page))
            .toString();
    assertTrue(list.contains("\"open\":\"t" + (page + 1) + "\""), list);
    assertTrue(!list.contains("HUSH"), list);
  }

  @ParameterizedTest
  @CsvSource({"any", "thing", "maybe", "keyed", "maybe.own", "keyed.own", "named"})
  void aListIsNotSortedByWhatMayHide(String field) {
    ask(
        "staff",
        "/text-loose",
        LooseCrud.class,
        "search",
        Map.of("size", 10, "sort", List.of(Map.of("fieldId", field, "direction", "ascending"))));
    assertTrue(
        paged.sort() == null || paged.sort().stream().noneMatch(one -> one.field().equals(field)),
        paged.toString());
  }

  /** The order tells of it too. */
  @ParameterizedTest
  @CsvSource({"by,false", "with,false", "named,true", "id,true"})
  void aListIsNotSortedByWhatIsHidden(String field, boolean sorted) {
    for (var role : List.of("staff", "boss")) {
      ask(
          role,
          "/text-rows",
          Rows.class,
          "search",
          Map.of("size", 10, "sort", List.of(Map.of("fieldId", field, "direction", "ascending"))));
      assertEquals(sorted || role.equals("boss"), !asked.pageable().sort().isEmpty(), role);
    }
  }
}
