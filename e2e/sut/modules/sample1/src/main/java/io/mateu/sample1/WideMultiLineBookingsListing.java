package io.mateu.sample1;

import io.mateu.uidl.annotations.Aggregate;
import io.mateu.uidl.annotations.Compact;
import io.mateu.uidl.annotations.GroupBy;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Line;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Trigger;
import io.mateu.uidl.annotations.TriggerType;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.math.BigDecimal;
import java.util.List;

/**
 * The real shape behind the second field report on multi-line rows: a {@code @Compact} listing
 * whose line 1 is wider than the page (it scrolls sideways), grouped by a column that sits LAST
 * (the group heading's cells are off to the right) with aggregated money columns, and labels that
 * already end in a dot ("Ref. Agency"). On a compact page the spacing tokens shrink to a pixel or
 * two, so the pairs of line 2 must keep their own typographic gaps.
 */
@UI("/multiline-bookings-wide")
@Title("Wide multi-line bookings")
@Compact
@Trigger(type = TriggerType.OnLoad, actionId = "search")
public class WideMultiLineBookingsListing
    implements Listing<WideMultiLineBookingsListing.Row> {

  public record Row(
      @Label("Reference Nº") String reference,
      String agency,
      @Line(2) @Label("Ref. Agency") String agencyRef,
      @Line(2) @Label("Conf. Ag.") String confAg,
      String status,
      @Line(2) @Label("Booking Date") String bookingDate,
      @Label("Lead name") String leadName,
      @Line(2) String type,
      String service,
      @Line(2) @Label("IATA") String iata,
      String start,
      String end,
      @Line(2) String delegation,
      @Line(2) String provider,
      @Line(2) @Label("Loc. Prov.") String providerLocator,
      @Line(2) String comments,
      @Aggregate BigDecimal purchase,
      @Aggregate BigDecimal sale,
      @Aggregate BigDecimal margin,
      @GroupBy String currency) {}

  static final List<Row> ROWS =
      List.of(
          new Row("1411569", "TUI Holland", "FBDGXS", "✓", "Ok", "12/6/2026 06:48 PM",
              "Dierikx + 1", "htl", "HOTEL ARBES/Prague", null, "12/12/2026", "12/15/2026",
              "DIRECT", "provizorní dodavatel", null, null, new BigDecimal("310.00"),
              new BigDecimal("362.40"), new BigDecimal("52.40"), "EUR"),
          new Row("2101822", "DNATA", "YAC/25958999", "✓", "Ok", "12/4/2026 08:06 PM",
              "Devon Jansen", "htl", "ARCHIBALD CITY HOTEL/Prague", "", "12/20/2026",
              "12/23/2026", "DIRECT", "ARCHIBALD NET, s.r.o.", "", "  ", new BigDecimal("420.00"),
              new BigDecimal("480.00"), new BigDecimal("60.00"), "EUR"),
          new Row("39691735", "TUI Holland (transfers)", "FBDD40", "✓", "Ok",
              "12/3/2026 09:26 AM", "MR Stafiichuk / Maksym",
              "gen", "transfer APT - NYX HOTEL PRAGUE BY LEON - APT", null, "12/24/2026",
              "12/27/2026", "DIRECT", "Jaromir HAKL", null,
              "MR Stafiichuk / Maksym NYX HOTEL PRAGUE BY LEON Panska 9 Přílet: 24-12-2026"
                  + " Odlet: 27-12-2026 EIN-PRG HV 5233 0700 0820 27-12 PRG-EIN HV 5236 1535 1700",
              new BigDecimal("95.00"), new BigDecimal("120.00"), new BigDecimal("25.00"), "EUR"),
          new Row("1411564", "TUI Holland", "FBDBDD", "✓", "Ok", "11/30/2026 04:19 PM",
              "Assmann + 4", "htl", "HOTEL ARBES/Prague", null, "4/2/2027", "4/6/2027",
              "DIRECT", "provizorní dodavatel", null, null, new BigDecimal("880.00"),
              new BigDecimal("990.00"), new BigDecimal("110.00"), "CZK"));

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    return new ListingData<>(new Page<>("", ROWS.size(), 0, ROWS.size(), ROWS));
  }
}
