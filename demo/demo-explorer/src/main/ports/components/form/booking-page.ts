// The TypeScript twin (@mateu-io/server): fields are the form; decorators put some in its header.
import { formLayout, headerBadge, kpi, Message, overline, subtitle, timestamp, title, toolbar, ui } from "@mateu-io/server";

@ui("booking")
@overline("Reservations")
@title("Booking HB-20431")
@subtitle("Lucía Fernández · 3 nights · Deluxe sea view")
@formLayout({ columns: 2 })
export class BookingPage {
  @timestamp("Last updated") updated = "8 Nov 2026, 10:42";

  @headerBadge({ color: "success" }) status = "Confirmed";
  @headerBadge({ color: "contrast" }) payment = "Prepaid";

  @kpi("Arrival") arrival = "14 Nov 2026";
  @kpi("Total") total = "€ 1,284.00";

  guest = "Lucía Fernández";
  adults = 2;

  @toolbar({ buttonStyle: "primary" })
  sendConfirmation() {
    return Message.success("Confirmation sent to lucia.fernandez@example.com");
  }
}
