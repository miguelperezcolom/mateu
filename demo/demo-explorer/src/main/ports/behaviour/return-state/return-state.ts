// Count arrivals and departures and show the last check time.
import { button, plainText, section, title, ui } from "@mateu-io/server";

@ui("return-state")
@title("Occupancy")
export class OccupancyCounter {
  @section("Guests in house") guests = 140;
  @plainText() updatedAt = "";
  @section("Shift") receptionist = "Grace";

  @button("Arrival (+1)") arrival() { this.guests++; return this; }
  @button("Departure (−1)") departure() { this.guests--; return this; }
  @button("Check time")
  check() {
    this.updatedAt = new Date().toTimeString().slice(0, 8);
    return this;
  }
}
