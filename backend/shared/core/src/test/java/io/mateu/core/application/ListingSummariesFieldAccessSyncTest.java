package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Aggregate;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.GroupBy;
import io.mateu.uidl.annotations.Summary;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.AggregateFunction;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * What a listing says ABOUT a column the caller may not read is that column's data too.
 *
 * <p>A row's {@code @EyesOnly} field is not drawn, not sent, not sortable and not filterable. Its
 * {@code @Aggregate} total, the {@code @GroupBy} groups keyed by its values and the {@code Summary}
 * band were still computed over it and sent to everybody: the sum of the salaries next to a listing
 * with no salary column — and, the search narrowed to one row, that row's salary.
 */
class ListingSummariesFieldAccessSyncTest {

  public static class Emp implements Identifiable {
    public String id;
    public String name;

    @Aggregate(AggregateFunction.sum)
    public int age;

    @EyesOnly(roles = "hr")
    @Aggregate(AggregateFunction.sum)
    public int salary;

    public Emp() {}

    Emp(String id, String name, int age, int salary) {
      this.id = id;
      this.name = name;
      this.age = age;
      this.salary = salary;
    }

    @Override
    public String id() {
      return id;
    }
  }

  public static class Graded implements Identifiable {
    public String id;
    public String name;

    @EyesOnly(roles = "hr")
    @GroupBy
    public String band;

    public Graded() {}

    Graded(String id, String name, String band) {
      this.id = id;
      this.name = name;
      this.band = band;
    }

    @Override
    public String id() {
      return id;
    }
  }

  @Summary(by = "band")
  public static class Banded extends Graded {
    @Aggregate(AggregateFunction.sum)
    public int bonus = 7;

    public Banded() {}

    Banded(String id, String name, String band) {
      super(id, name, band);
    }
  }

  private static <T extends Identifiable> CrudStore<T> storeOf(List<T> rows) {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return rows.stream().filter(row -> row.id().equals(id)).findFirst();
      }

      @Override
      public String save(T entity) {
        return entity.id();
      }

      @Override
      public List<T> findAll() {
        return rows;
      }

      @Override
      public void deleteAllById(List<String> selectedIds) {}
    };
  }

  static final List<Emp> EMPS =
      List.of(new Emp("1", "Ana", 30, 41111), new Emp("2", "Bea", 40, 52222));
  static final List<Graded> GRADED =
      List.of(new Graded("1", "Ana", "BAND-SECRET-A"), new Graded("2", "Bea", "BAND-SECRET-B"));

  @UI("/sum-emps")
  public static class EmpsCrud extends AutoCrud<Emp> {
    @Override
    public CrudStore<Emp> store() {
      return storeOf(EMPS);
    }
  }

  @UI("/sum-graded")
  public static class GradedCrud extends AutoCrud<Graded> {
    @Override
    public CrudStore<Graded> store() {
      return storeOf(GRADED);
    }
  }

  @UI("/sum-banded")
  public static class BandedCrud extends AutoCrud<Banded> {
    @Override
    public CrudStore<Banded> store() {
      return storeOf(
          List.of(
              new Banded("1", "Ana", "BAND-SECRET-A"), new Banded("2", "Bea", "BAND-SECRET-B")));
    }
  }

  /** A hand-written listing: its groups are synthesized from the page, its totals are its own. */
  @UI("/sum-graded-listing")
  public static class GradedListing implements Listing<Graded> {
    @Override
    public ListingData<Graded> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(GRADED);
    }
  }

  static TestMateu mateu;
  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  @BeforeAll
  static void boot() {
    mateu =
        TestMateu.withUis(EmpsCrud.class, GradedCrud.class, BandedCrud.class, GradedListing.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static String run(Class<?> type, String route, String action, String... roles) {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(route)
                .serverSideType(type.getName())
                .actionId(action)
                .initiatorComponentId("x")
                .componentState(Map.of("size", 10, "page", "search".equals(action) ? 0 : 0))
                .parameters(Map.of())
                .build(),
            roles.length == 0 ? Map.of() : TestIdentities.headersWithRoles(roles));
    return JSON.valueToTree(increment).toString();
  }

  @Test
  void theTotalOfAHiddenColumnIsNotSent() {
    var rows = run(EmpsCrud.class, "/sum-emps", "search");
    assertThat(rows).contains("Ana").contains("\"age\":70.0");
    assertThat(rows).doesNotContain("93333").doesNotContain("salary");
    assertThat(run(EmpsCrud.class, "/sum-emps", "search", "hr")).contains("\"salary\":93333.0");
  }

  @Test
  void theTotalIsNotSentForAPageWithNoRowsEither() {
    var beyond =
        JSON.valueToTree(
                mateu.run(
                    RunActionRqDto.builder()
                        .route("/sum-emps")
                        .consumedRoute("/sum-emps")
                        .serverSideType(EmpsCrud.class.getName())
                        .actionId("search")
                        .initiatorComponentId("x")
                        .componentState(Map.of("size", 10, "page", 99))
                        .parameters(Map.of())
                        .build()))
            .toString();
    assertThat(beyond).doesNotContain("93333").doesNotContain("salary");
  }

  @Test
  void aListingIsNotGroupedByAHiddenColumn() {
    var rows = run(GradedCrud.class, "/sum-graded", "search");
    assertThat(rows).contains("Ana").doesNotContain("BAND-SECRET");
    assertThat(run(GradedCrud.class, "/sum-graded", "")).doesNotContain("\"groupBy\":\"band\"");
    assertThat(run(GradedCrud.class, "/sum-graded", "search", "hr"))
        .contains("\"value\":\"BAND-SECRET-A\"");
    assertThat(run(GradedCrud.class, "/sum-graded", "", "hr")).contains("\"groupBy\":\"band\"");
  }

  @Test
  void aHandWrittenListingsSynthesizedGroupsAreNotSentEither() {
    assertThat(run(GradedListing.class, "/sum-graded-listing", "search"))
        .contains("Ana")
        .doesNotContain("BAND-SECRET");
    assertThat(run(GradedListing.class, "/sum-graded-listing", "search", "hr"))
        .contains("\"value\":\"BAND-SECRET-A\"");
  }

  @Test
  void theSummaryBandKeyedByAHiddenColumnIsNotSent() {
    assertThat(run(BandedCrud.class, "/sum-banded", "search"))
        .contains("Ana")
        .doesNotContain("BAND-SECRET");
    assertThat(run(BandedCrud.class, "/sum-banded", "search", "hr")).contains("BAND-SECRET-A");
  }
}
