package io.mateu.sample1.app.loads;

import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.util.stream.IntStream;

/** Two columns that load after the rows: one call per row, and one for them all. */
@UI("/loads-listing")
@Title("Orders")
public class LoadsListing implements Listing<LoadsListing.Order> {

  public record Order(
      String id,
      String customerId,
      @Load(
              url = "/e2e-api/loads/customers/${row.customerId}",
              proxy = true,
              valuePath = "name")
          String customer,
      @Load(
              url = "/e2e-api/loads/customers?ids=${ids}",
              proxy = true,
              batchKey = "id",
              batchRowKey = "customerId",
              valuePath = "city")
          String city) {}

  @Override
  public ListingData<Order> search(SearchRequest request, HttpRequest httpRequest) {
    var pageable = request.pageable();
    int size = pageable != null && pageable.size() > 0 ? pageable.size() : 10;
    int page = pageable != null ? Math.max(0, pageable.page()) : 0;
    var rows =
        IntStream.rangeClosed(1, 12)
            .skip((long) page * size)
            .limit(size)
            .mapToObj(i -> new Order("O-" + i, "C-" + i, null, null))
            .toList();
    return new ListingData<>(new Page<>("", size, page, 12, rows));
  }
}
