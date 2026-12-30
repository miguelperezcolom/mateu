// The header shows status, last update and booking totals.
import { headerBadge, kpi, overline, subtitle, timestamp, titlePlaceholder, ui } from "@mateu-io/server";

@ui("new-booking")
@overline("Reservations")
@titlePlaceholder("New booking…")
@subtitle("Fill in the guest to give the booking its name")
export class NewBookingPage {
  guest = "";
  room = "214";
  @headerBadge({ color: "success" }) status = "Confirmed";
  @headerBadge({ color: "warning", label: "VIP" }) vip = true;
  @timestamp("Last updated") updatedAt = "2026-11-08 09:30";
  @kpi("Nights") nights = "4";
  @kpi("Total") total = "€ 1,240";
}
