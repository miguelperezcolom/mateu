package io.mateu.apptemplates.common.backend;

import io.mateu.uidl.data.DateRange;
import io.mateu.uidl.data.Direction;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import java.lang.reflect.RecordComponent;
import java.util.LinkedHashMap;
import java.util.Map;

/** Turns what a Mateu listing asks for into a binding v1 {@link Query}, and back. */
public final class Queries {

  private Queries() {}

  /**
   * The query of a listing's search: its text, page, sort, and the filters record — a {@code
   * DateRange} component becomes {@code <name>_from} / {@code <name>_to}, a collection a comma list.
   */
  public static Query of(SearchRequest request) {
    var pageable = request.pageable();
    var size = pageable != null && pageable.size() > 0 ? pageable.size() : Query.DEFAULT_SIZE;
    var page = pageable != null ? pageable.page() : 0;
    String sort = null;
    var descending = false;
    if (pageable != null && pageable.sort() != null && !pageable.sort().isEmpty()) {
      sort = pageable.sort().get(0).field();
      descending = pageable.sort().get(0).direction() == Direction.descending;
    }
    return new Query(
        request.searchText(), page, size, sort, descending, filtersOf(request.filters()), Map.of());
  }

  public static Map<String, String> filtersOf(Object filters) {
    var out = new LinkedHashMap<String, String>();
    if (filters == null) {
      return out;
    }
    if (filters.getClass().isRecord()) {
      for (RecordComponent c : filters.getClass().getRecordComponents()) {
        try {
          put(out, c.getName(), c.getAccessor().invoke(filters));
        } catch (ReflectiveOperationException e) {
          throw new IllegalStateException(e);
        }
      }
      return out;
    }
    for (var field : filters.getClass().getDeclaredFields()) {
      if (java.lang.reflect.Modifier.isStatic(field.getModifiers())) {
        continue;
      }
      try {
        field.setAccessible(true);
        put(out, field.getName(), field.get(filters));
      } catch (ReflectiveOperationException | RuntimeException e) {
        // a field we cannot read filters nothing
      }
    }
    return out;
  }

  private static void put(Map<String, String> out, String name, Object value) {
    if (value instanceof DateRange range) {
      if (range.from() != null) {
        out.put(name + "_from", range.from().toString());
      }
      if (range.to() != null) {
        out.put(name + "_to", range.to().toString());
      }
      return;
    }
    var text = PortCrudStore.asParam(value);
    if (text != null && !text.isBlank()) {
      out.put(name, text);
    }
  }

  /** A port's page as the listing data a Mateu listing renders. */
  public static <T> ListingData<T> listing(PageResult<T> result, Query query) {
    return new ListingData<>(
        new Page<>("", query.size(), query.page(), result.total(), result.items()));
  }
}
