package io.mateu.sample1;

import io.mateu.uidl.annotations.MainFilter;
import io.mateu.uidl.annotations.PageSize;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.NumberRange;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.Filterable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Searchable;
import java.util.List;
import java.util.stream.IntStream;

/**
 * Quick filters + a declared default page size: the customer and status filters are
 * {@code @MainFilter} (inline fields above the grid, with a Search button), the city stays in the
 * smart search bar's "Filter by" panel, and the listing opens 25 rows a page ({@code @PageSize}) —
 * until the user picks another size in the pager. Answers page and size itself, like a query
 * service would.
 */
@UI("/quick-filters")
@Title("Orders")
@PageSize(25)
public class QuickFilterOrders
    implements Listing<QuickFilterOrders.Order>,
        Searchable,
        Filterable<QuickFilterOrders.OrderFilters> {

  public enum Status {
    OPEN,
    SHIPPED,
    CANCELLED
  }

  public record Order(String id, String customer, String city, Status status, int amount) {}

  public record OrderFilters(
      @MainFilter String customer, @MainFilter Status status, String city, NumberRange amount) {}

  static final List<String> CUSTOMERS = List.of("Acme", "Globex", "Initech", "Umbrella");
  static final List<String> CITIES = List.of("Lisbon", "Oslo", "Madrid");

  static final List<Order> ORDERS =
      IntStream.rangeClosed(1, 120)
          .mapToObj(
              i ->
                  new Order(
                      "O-%03d".formatted(i),
                      CUSTOMERS.get(i % CUSTOMERS.size()),
                      CITIES.get(i % CITIES.size()),
                      Status.values()[i % 3],
                      i * 7))
          .toList();

  @Override
  public ListingData<Order> search(SearchRequest request, HttpRequest httpRequest) {
    var words = request.searchText() == null ? "" : request.searchText().trim().toLowerCase();
    var f = filters(request);
    var rows =
        ORDERS.stream()
            .filter(o -> words.isEmpty() || (o.id() + " " + o.customer()).toLowerCase().contains(words))
            .filter(
                o ->
                    f == null
                        || f.customer() == null
                        || f.customer().isBlank()
                        || o.customer().toLowerCase().contains(f.customer().toLowerCase()))
            .filter(o -> f == null || f.status() == null || o.status() == f.status())
            .filter(
                o ->
                    f == null
                        || f.city() == null
                        || f.city().isBlank()
                        || o.city().toLowerCase().contains(f.city().toLowerCase()))
            .filter(o -> f == null || f.amount() == null || f.amount().contains(o.amount()))
            .toList();
    var pageable = request.pageable();
    int size = pageable.size() > 0 ? pageable.size() : 25;
    int page = Math.max(0, pageable.page());
    int from = Math.min(page * size, rows.size());
    int to = Math.min(from + size, rows.size());
    return new ListingData<>(new Page<>("", size, page, rows.size(), rows.subList(from, to)));
  }
}
