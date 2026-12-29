// The stay spans both columns above the guest and room.
import { section, title, ui, zones } from "@mateu-io/server";

@ui("reservation")
@title("Reservation")
@zones(["left", "64%"], ["right", "36%"])
export class ReservationDesk {
  @section("Stay") locator = "ABC123";
  @section("Guest", { zone: "left" }) guest = "Ada Lovelace";
  @section("Guest", { zone: "left" }) email = "ada@example.com";
  @section("Room", { zone: "right" }) room = "214";
  @section("Payment", { zone: "right" }) card = "**** 4242";
}
