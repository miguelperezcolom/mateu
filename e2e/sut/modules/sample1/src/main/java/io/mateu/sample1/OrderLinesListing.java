package io.mateu.sample1;

import io.mateu.uidl.annotations.Aggregate;
import io.mateu.uidl.annotations.GroupBy;
import io.mateu.uidl.annotations.GroupDisplay;
import io.mateu.uidl.annotations.IconFor;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Summary;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.ToneWhen;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.AggregateFunction;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Searchable;
import java.util.List;

/**
 * Wave 1 §2–§3 of the back-office components (design/backoffice-components.md): an order book
 * with ONE ROW PER ORDER LINE whose order columns (ref, customer) are drawn once per order
 * ({@code @GroupBy(display = SPAN)}), the product type as an ICON by value, negative amounts in the
 * danger tone (a cell rule) and refund lines toned on the whole row (a row rule), and a SUMMARY BAND
 * with one line per currency above the grid that follows the search.
 */
@UI("/order-lines")
@Title("Order lines")
public class OrderLinesListing implements Listing<OrderLinesListing.Line>, Searchable {

  @Summary(by = "currency")
  @ToneWhen(expr = "row.amount < 0", tone = "warning")
  public record Line(
      @GroupBy(
              display = GroupDisplay.SPAN,
              columns = {"order", "customer"})
          String order,
      String customer,
      @IconFor(value = "HOTEL", icon = "vaadin:bed", label = "Hotel")
          @IconFor(value = "FLIGHT", icon = "vaadin:airplane", tone = "info", label = "Flight")
          String type,
      String item,
      String currency,
      @ToneWhen(expr = "row.amount < 0", tone = "danger")
          @Stereotype(FieldStereotype.money)
          @Aggregate(AggregateFunction.sum)
          double amount) {}

  static final List<Line> LINES =
      List.of(
          new Line("ORD-1", "Northwind", "HOTEL", "3 nights, double", "EUR", 420.0),
          new Line("ORD-1", "Northwind", "FLIGHT", "MAD → LPA", "EUR", 180.5),
          new Line("ORD-2", "Contoso", "HOTEL", "2 nights, single", "USD", 260.0),
          new Line("ORD-3", "Fabrikam", "FLIGHT", "LHR → JFK", "USD", 610.0),
          new Line("ORD-3", "Fabrikam", "HOTEL", "Refund: late cancellation", "USD", -90.0),
          new Line("ORD-4", "Northwind", "HOTEL", "1 night, suite", "EUR", 310.0));

  @Override
  public ListingData<Line> search(SearchRequest request, HttpRequest httpRequest) {
    var text = request.searchText() == null ? "" : request.searchText().toLowerCase().trim();
    var rows =
        LINES.stream()
            .filter(
                line ->
                    text.isEmpty()
                        || (line.order() + " " + line.customer() + " " + line.item())
                            .toLowerCase()
                            .contains(text))
            .toList();
    return new ListingData<>(new Page<>("", rows.size(), 0, rows.size(), rows));
  }
}
