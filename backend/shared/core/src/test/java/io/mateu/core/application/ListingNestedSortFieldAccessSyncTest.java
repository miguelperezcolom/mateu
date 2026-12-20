package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.Sort;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * A sort by a PATH into a row ({@code badge.code}) is refused like a sort by a column, when the
 * caller may not read where the path ends.
 *
 * <p>The listing guard drops a sort on a field the caller may not read, comparing the sort field
 * with the names of the row's own fields. A path is not one of those names, so {@code badge.code} —
 * the restricted {@code code} of the row's nested {@code badge} — reached the listing's search as
 * it came. A search backed by a database sorts by such paths (Spring Data's {@code
 * Sort.by("badge.code")}), and the order of the rows tells the hidden values apart.
 */
class ListingNestedSortFieldAccessSyncTest {

  public static class Badge {
    public String label = "b";

    @EyesOnly(roles = "hr")
    public String code = "c";
  }

  public static class Emp {
    public String id = "1";
    public String name = "Ana";
    public Badge badge = new Badge();

    @EyesOnly(roles = "hr")
    public Badge payroll = new Badge();
  }

  static volatile List<Sort> seen;

  @UI("/nested-sort-emps")
  public static class Emps implements Listing<Emp> {
    @Override
    public ListingData<Emp> search(SearchRequest request, HttpRequest httpRequest) {
      seen = request.pageable().sort();
      return ListingData.from(List.of(new Emp()));
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Emps.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static List<String> sortedBy(List<String> fields, String... roles) {
    seen = null;
    mateu.run(
        RunActionRqDto.builder()
            .route("/nested-sort-emps")
            .consumedRoute("/nested-sort-emps")
            .serverSideType(Emps.class.getName())
            .actionId("search")
            .initiatorComponentId("x")
            .componentState(
                Map.of(
                    "size",
                    10,
                    "sort",
                    fields.stream()
                        .map(field -> Map.of("fieldId", field, "direction", "asc"))
                        .toList()))
            .parameters(Map.of())
            .build(),
        roles.length == 0 ? Map.of() : TestIdentities.headersWithRoles(roles));
    return seen.stream().map(Sort::field).toList();
  }

  @Test
  void aPathEndingInARestrictedFieldIsNotSortedBy() {
    assertThat(sortedBy(List.of("badge.code", "name"))).containsExactly("name");
  }

  @Test
  void aPathThroughARestrictedFieldIsNotSortedBy() {
    assertThat(sortedBy(List.of("payroll.label", "name"))).containsExactly("name");
  }

  @Test
  void aPathTheCallerMayReadIsKept() {
    assertThat(sortedBy(List.of("badge.label", "name"))).containsExactly("badge.label", "name");
    assertThat(sortedBy(List.of("badge.code", "payroll.label"), "hr"))
        .containsExactly("badge.code", "payroll.label");
  }
}
