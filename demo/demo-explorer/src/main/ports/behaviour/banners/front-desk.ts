// Show the two notices every time the page opens.
import { banner, title, ui } from "@mateu-io/server";

@ui("front-desk")
@title("Front desk")
export class MaintenanceNotices {
  room = "214";

  @banner("INFO", "Lift maintenance")
  lift() { return "The east lift is out of service until 14:00."; }

  @banner("WARNING", "Overbooking risk")
  overbooking() { return "Saturday is at 103% — confirm the walk-in policy."; }
}
