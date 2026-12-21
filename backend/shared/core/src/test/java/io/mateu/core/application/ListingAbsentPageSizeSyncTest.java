package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.PageSize;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * A search that names no page size is not a search for every row.
 *
 * <p>The listing guard bounds what a client may ask for: {@code size: 0}, a negative one or one
 * past the maximum all become the maximum, because a size of 0 means "every row" to a store's
 * default {@code find}. A request that simply LEFT {@code size} OUT (or sent it null or blank) went
 * round the guard — there was nothing to clamp — and reached the listing as {@code size = 0}: the
 * one spelling of "everything" a client could still send.
 */
class ListingAbsentPageSizeSyncTest {

  public record Row(String id) {}

  static volatile Pageable seen;

  private static ListingData<Row> page(SearchRequest request) {
    seen = request.pageable();
    var all = new ArrayList<Row>();
    for (int i = 0; i < 1000; i++) {
      all.add(new Row("r" + i));
    }
    // what CrudStore's default find does with a page size of 0: the whole table
    int size = request.pageable().size() > 0 ? request.pageable().size() : all.size();
    return new ListingData<>(new Page<>("", size, 0, all.size(), all.subList(0, size)));
  }

  @UI("/unsized-rows")
  public static class UnsizedRows implements Listing<Row> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return page(request);
    }
  }

  @UI("/sized-rows")
  @PageSize(35)
  public static class SizedRows implements Listing<Row> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return page(request);
    }
  }

  private static void search(TestMateu mateu, Class<?> type, String route, Map<String, Object> s) {
    seen = null;
    mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(route)
            .serverSideType(type.getName())
            .actionId("search")
            .initiatorComponentId("x")
            .componentState(s)
            .build());
  }

  private static List<Map<String, Object>> sizeLeftOut() {
    var nullSize = new HashMap<String, Object>();
    nullSize.put("size", null);
    return List.of(Map.of(), nullSize, Map.of("size", ""), Map.of("page", 0));
  }

  @Test
  void aSearchWithNoSizeIsBoundedLikeAnyOther() {
    try (var mateu = TestMateu.withUis(UnsizedRows.class)) {
      for (var state : sizeLeftOut()) {
        search(mateu, UnsizedRows.class, "/unsized-rows", state);
        assertThat(seen).as("state %s", state).isNotNull();
        assertThat(seen.size()).as("page size for state %s", state).isEqualTo(20);
      }
    }
  }

  @Test
  void aSearchWithNoSizeStillGetsTheDeclaredDefault() {
    try (var mateu = TestMateu.withUis(SizedRows.class)) {
      for (var state : sizeLeftOut()) {
        search(mateu, SizedRows.class, "/sized-rows", state);
        assertThat(seen.size()).as("page size for state %s", state).isEqualTo(35);
      }
    }
  }

  @Test
  void anExplicitSizeIsKept() {
    try (var mateu = TestMateu.withUis(UnsizedRows.class)) {
      search(mateu, UnsizedRows.class, "/unsized-rows", Map.of("size", 50));
      assertThat(seen.size()).isEqualTo(50);
    }
  }
}
