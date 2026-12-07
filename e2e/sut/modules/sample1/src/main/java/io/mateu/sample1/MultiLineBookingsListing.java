package io.mateu.sample1;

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
import java.util.List;

/**
 * A listing whose rows run over two lines ({@code @Line(2)} on nine of its columns), with BLANK
 * values (no IATA, no voucher on some bookings) and a LONG one (remarks) — the shape of the field
 * report on 3.0.19 ("it's not clear what belongs to each booking"). Every renderer must draw each
 * booking as ONE block (no rule between its own lines), its line 2 as a muted sub-line, skip the
 * blank pairs and cut a long value with an ellipsis (its full text in the tooltip).
 */
@UI("/multiline-bookings")
@Title("Multi-line bookings")
@Trigger(type = TriggerType.OnLoad, actionId = "search")
public class MultiLineBookingsListing implements Listing<MultiLineBookingsListing.Row> {

  public record Row(
      String locator,
      String hotel,
      String holder,
      String arrival,
      String departure,
      @Line(2) String agency,
      @Line(2) String iata,
      @Line(2) String voucher,
      @Line(2) String board,
      @Line(2) String roomType,
      @Line(2) Integer adults,
      @Line(2) Integer children,
      @Line(2) String market,
      @Line(2) String remarks) {}

  static final String LONG_REMARKS =
      "Late arrival around midnight, guest asked for a quiet room away from the lift, a baby cot"
          + " and an extra pillow; pays the city tax at check-out and wants the invoice in the name"
          + " of the company, with the VAT number written on the booking voucher";

  static final List<Row> ROWS =
      List.of(
          new Row("BK-1001", "Riu Plaza España", "Ana López", "2026-12-10", "2026-12-14",
              "Viajes Sol", "78-2 0123 4", "V-88231", "Half board", "Double sea view", 2, 0,
              "Spain", LONG_REMARKS),
          new Row("BK-1002", "Riu Palace Maspalomas", "John Smith", "2026-12-11", "2026-12-18",
              "Direct", null, "", "All inclusive", "Junior suite", 2, 1, "United Kingdom", null),
          new Row("BK-1003", "Riu Plaza Berlin", "Klara Müller", "2026-12-12", "2026-12-13",
              "Booking.com", null, "BC-55120", "Room only", "Single", 1, 0, "Germany", "   "),
          new Row("BK-1004", "Riu Republica", "Peter de Vries", "2026-12-15", "2026-12-22",
              "TUI", "12-3 4567 8", "TUI-9087", "All inclusive", "Double", 2, 2, "Netherlands",
              "Anniversary: flowers and cava in the room on arrival"),
          new Row("BK-1005", "Riu Plaza Guadalajara", "María Pérez", "2026-12-20", "2026-12-23",
              "Direct", null, null, "Breakfast", "Double", 2, 0, "Mexico", null));

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    return new ListingData<>(new Page<>("", ROWS.size(), 0, ROWS.size(), ROWS));
  }
}
