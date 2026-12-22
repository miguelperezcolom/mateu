package io.mateu.sample1.pages;

import io.mateu.uidl.annotations.Frozen;
import io.mateu.uidl.annotations.FrozenEdge;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/**
 * A wide listing: {@code @Frozen} keeps the customer in view while the other columns scroll
 * sideways, and {@code @Frozen(FrozenEdge.END)} keeps the total at the end edge. The customer is
 * declared after the order number, but a frozen column is moved to its edge. (3.4)
 */
@UI("/frozen-orders")
@Title("Wide orders")
public class FrozenColumnsOrdersPage implements Listing<FrozenColumnsOrdersPage.Order> {

  public record Order(
      String number,
      @Frozen String customer,
      LocalDate ordered,
      LocalDate shipBy,
      String city,
      String country,
      String channel,
      String salesRep,
      String warehouse,
      String carrier,
      int lines,
      String status,
      @Frozen(FrozenEdge.END) double total) {}

  private static final String[] CUSTOMERS = {
    "North Ridge Traders", "Blue Harbour Foods", "Alpine Outfitters", "Sunrise Bakery",
    "Green Valley Farms", "Harbor Lights Café"
  };
  private static final String[] CITIES = {"Lyon", "Porto", "Graz", "Ghent", "Turin", "Malmö"};
  private static final String[] COUNTRIES = {
    "France", "Portugal", "Austria", "Belgium", "Italy", "Sweden"
  };
  private static final String[] STATUSES = {"Open", "Picking", "Shipped", "Invoiced"};

  @Override
  public ListingData<Order> search(SearchRequest request, HttpRequest httpRequest) {
    var rows = new ArrayList<Order>();
    for (int i = 0; i < 24; i++) {
      rows.add(
          new Order(
              "SO-" + (1040 + i),
              CUSTOMERS[i % CUSTOMERS.length],
              LocalDate.of(2026, 11, 1).plusDays(i),
              LocalDate.of(2026, 11, 8).plusDays(i),
              CITIES[i % CITIES.length],
              COUNTRIES[i % COUNTRIES.length],
              i % 3 == 0 ? "Web shop" : i % 3 == 1 ? "Phone" : "Field sales",
              i % 2 == 0 ? "M. Laurent" : "A. Costa",
              i % 2 == 0 ? "North hub" : "South hub",
              i % 4 == 0 ? "Road freight" : "Parcel",
              1 + i % 7,
              STATUSES[i % STATUSES.length],
              120.5 + i * 37.25));
    }
    return ListingData.from(List.copyOf(rows));
  }
}
