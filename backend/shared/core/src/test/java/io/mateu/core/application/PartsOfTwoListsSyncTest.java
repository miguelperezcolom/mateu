package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.JsonSerializer;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Searchable;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import io.mateu.uidl.interfaces.SelectedItem;
import io.mateu.uidl.interfaces.Selector;
import java.io.File;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * conformance/who-sees-what/two-lists.json: a class that two lists declare stays open only if the
 * caller can open one of the places that declare it. .NET, Python and TypeScript run the same
 * table.
 */
class PartsOfTwoListsSyncTest {

  private static final List<String> DID = new ArrayList<>();

  public abstract static class Piece implements Identifiable {
    public String id = "7";
    public String name = "";

    @Override
    public String id() {
      return id;
    }

    @Button
    public void ring() {
      DID.add("ring");
    }
  }

  public static class Row extends Piece {}

  public static class Nested extends Piece {}

  public static class Opened extends Piece {}

  public static class InnerRow extends Piece {}

  public static class DialogRow extends Piece {}

  public static class Inner implements Listing<InnerRow> {
    @Override
    public ListingData<InnerRow> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(seven(new InnerRow()));
    }
  }

  public static class Choice implements Listing<DialogRow>, Selector<String> {
    @Override
    public ListingData<DialogRow> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(seven(new DialogRow()));
    }

    @Override
    public SelectedItem<String> selected(HttpRequest httpRequest) {
      return new SelectedItem<>("7", "SEVEN");
    }

    @Override
    public String fieldId() {
      return "chosen";
    }

    @Override
    public Selector withFieldId(String name) {
      return this;
    }
  }

  private static <T extends Piece> T seven(T row) {
    row.name = "SEVEN";
    return row;
  }

  public static class First extends Piece {
    public Nested nested = new Nested();
    public Inner inner = new Inner();

    @Searchable(selector = Choice.class)
    public String chosen;

    @Button
    public Opened open() {
      return new Opened();
    }
  }

  public static class Second extends Piece {
    public Nested nested = new Nested();
    public Inner inner = new Inner();

    @Searchable(selector = Choice.class)
    public String chosen;

    @Button
    public Opened open() {
      return new Opened();
    }
  }

  private static <T extends Piece> CrudStore<T> stored(Supplier<T> one) {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return Optional.of(one.get());
      }

      @Override
      public String save(T entity) {
        return entity.id;
      }

      @Override
      public List<T> findAll() {
        return List.of(one.get());
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  /** A crud: its filters are of the class of its records. */
  public abstract static class Cruds extends AutoCrud<First> {
    @Override
    public CrudStore<First> store() {
      return stored(First::new);
    }
  }

  public abstract static class OtherCruds extends AutoCrud<Second> {
    @Override
    public CrudStore<Second> store() {
      return stored(Second::new);
    }
  }

  public abstract static class Lists implements Listing<Row>, Navigable<Second, String> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(new Row());
    }

    @Override
    public Second view(String id, HttpRequest httpRequest) {
      return new Second();
    }
  }

  @UI("/two-crud-nothing")
  public static class CrudOpen extends Cruds {}

  @UI("/two-crud-role")
  @EyesOnly(roles = "boss")
  public static class CrudByRole extends Cruds {}

  @UI("/two-crud-address")
  public static class CrudByAddress extends Cruds {}

  @UI("/two-crud-record")
  public static class CrudByRecord extends Cruds {}

  @UI("/two-other-nothing")
  public static class OtherCrudOpen extends OtherCruds {}

  @UI("/two-other-role")
  @EyesOnly(roles = "boss")
  public static class OtherCrudByRole extends OtherCruds {}

  @UI("/two-other-address")
  public static class OtherCrudByAddress extends OtherCruds {}

  @UI("/two-other-record")
  public static class OtherCrudByRecord extends OtherCruds {}

  @UI("/two-list-nothing")
  public static class ListOpen extends Lists {}

  @UI("/two-list-role")
  @EyesOnly(roles = "boss")
  public static class ListByRole extends Lists {}

  @UI("/two-list-address")
  public static class ListByAddress extends Lists {}

  @UI("/two-list-record")
  public static class ListByRecord extends Lists {}

  private static final Map<String, List<Class<?>>> LISTS = new LinkedHashMap<>();
  private static final Map<String, Class<?>> PARTS = new LinkedHashMap<>();

  static {
    LISTS.put("nothing", List.of(CrudOpen.class, OtherCrudOpen.class, ListOpen.class));
    LISTS.put("role", List.of(CrudByRole.class, OtherCrudByRole.class, ListByRole.class));
    LISTS.put(
        "address", List.of(CrudByAddress.class, OtherCrudByAddress.class, ListByAddress.class));
    LISTS.put(
        "record address", List.of(CrudByRecord.class, OtherCrudByRecord.class, ListByRecord.class));
    PARTS.put("inner", Inner.class);
    PARTS.put("innerrow", InnerRow.class);
    PARTS.put("nested", Nested.class);
    PARTS.put("opened", Opened.class);
    PARTS.put("dialog", Choice.class);
    PARTS.put("dialogrow", DialogRow.class);
  }

  @Test
  void aPartStaysOpenOnlyWhereOneOfItsListsOpensIt(@TempDir Path specs) throws IOException {
    JsonNode table =
        new ObjectMapper().readTree(new File("../../../conformance/who-sees-what/two-lists.json"));
    var ways = new ArrayList<String>();
    table.get("ways").forEach(way -> ways.add(way.asText()));
    assertThat(ways).containsExactlyElementsOf(LISTS.keySet());
    var routes = new StringBuilder("type: Routes\nroutes:\n");
    for (var kind : List.of("crud", "other", "list")) {
      for (var at : List.of("-address", "-record/:id")) {
        routes.append("  - {route: 'two-" + kind + at + "', access: {roles: [boss]}}\n");
      }
    }
    SpecsDir.write(specs, Map.of("routes.yaml", routes.toString()));
    SpecsDir.over(
        specs,
        cl -> {
          var expected = new LinkedHashMap<String, Boolean>();
          var given = new LinkedHashMap<String, Boolean>();
          for (var first : ways) {
            // on its own first: a class that only one list declares
            var alone = LISTS.get(first).get(0);
            asks(first, first.equals("nothing"), expected, given, alone);
            for (var second : ways) {
              var says =
                  first.equals("nothing") || second.equals("nothing")
                      ? table.get("one of them closed by nothing")
                      : table.get("both closed");
              var same = says.asText().equals("the same");
              for (var other : LISTS.get(second).subList(1, 3)) {
                var name = first + " + " + second + " " + other.getSuperclass().getSimpleName();
                asks(name, same, expected, given, alone, other);
              }
            }
          }
          assertThat(given).isEqualTo(expected);
          return null;
        });
  }

  private static void asks(
      String name,
      boolean open,
      Map<String, Boolean> expected,
      Map<String, Boolean> given,
      Class<?>... lists) {
    try (var mateu = TestMateu.withUis(lists)) {
      PARTS.forEach(
          (part, type) -> {
            assertThat(answers(mateu, type, "boss")).as(name + ": " + part).isTrue();
            expected.put(name + ": " + part, open);
            given.put(name + ": " + part, answers(mateu, type, "staff"));
          });
    }
  }

  private static boolean answers(TestMateu mateu, Class<?> part, String role) {
    DID.clear();
    var list = Listing.class.isAssignableFrom(part);
    try {
      var answer =
          mateu.run(
              RunActionRqDto.builder()
                  .route("")
                  .consumedRoute("_empty")
                  .serverSideType(part.getName())
                  .actionId(list ? "search" : "ring")
                  .initiatorComponentId("x")
                  .componentState(Map.of("id", "7"))
                  .parameters(Map.of())
                  .build(),
              TestIdentities.headersWithRoles(role));
      return list ? JsonSerializer.toJson(answer).contains("SEVEN") : !DID.isEmpty();
    } catch (MateuForbiddenException refused) {
      return false;
    }
  }
}
