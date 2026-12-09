package io.mateu.uidl.interfaces;

import io.mateu.uidl.annotations.Internal;
import io.mateu.uidl.data.Direction;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.Sort;
import java.util.List;

/**
 * Builds the {@link SearchRequest} for a listing search from the component state: free text (only
 * when the listing is {@link Searchable}), the hydrated filters object (only when it is {@link
 * Filterable}), and the {@link Pageable}. Sort entries accept both the {@code fieldId} key (sent by
 * the declarative listing grid) and the {@code field} key (sent by the CRUD grid). Criteria are not
 * extracted here — the CRUD engine adds them on its path.
 */
@Internal
public final class SearchRequestBuilder {

  public static SearchRequest build(Object listing, HttpRequest httpRequest) {
    String searchText = null;
    if (listing instanceof Searchable) {
      searchText = httpRequest.getString("searchText");
    }
    Object filters = null;
    if (listing instanceof Filterable<?> filterable) {
      filters =
          MateuInstanceFactory.newInstance(
              filterable.filtersClass(),
              FilterStateAssembler.assemble(
                  filterable.filtersClass(), httpRequest.runActionRq().componentState()),
              httpRequest);
    }
    return new SearchRequest(
        searchText,
        filters,
        List.of(),
        withDeclaredSize(pageable(httpRequest), listing),
        IdSetFilter.from(httpRequest.runActionRq().componentState()));
  }

  /** No size asked ({@code size} absent or 0): the listing's declared default page size. */
  private static Pageable withDeclaredSize(Pageable pageable, Object listing) {
    if (pageable.size() > 0) {
      return pageable;
    }
    int declared = PageSizeSupplier.of(listing);
    return declared > 0 ? new Pageable(pageable.page(), declared, pageable.sort()) : pageable;
  }

  public static Pageable pageable(HttpRequest httpRequest) {
    return new Pageable(
        httpRequest.getInt("page"),
        httpRequest.getInt("size"),
        httpRequest.getListOfMaps("sort").stream()
            .filter(map -> map.containsKey("direction"))
            .map(
                map ->
                    new Sort(
                        (String)
                            (map.get("fieldId") != null ? map.get("fieldId") : map.get("field")),
                        Direction.parse(map.get("direction"))))
            .toList());
  }

  private SearchRequestBuilder() {}
}
