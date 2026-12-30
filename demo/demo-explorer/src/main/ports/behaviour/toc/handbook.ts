// The table of contents links to each section.
import { multiline, section, title, toc, ui } from "@mateu-io/server";

@ui("handbook")
@title("Hotel handbook")
@toc()
export class HotelHandbook {
  @section("Arrival") checkInFrom = "15:00";
  @section("Rooms") @multiline() rooms = "…";
  @section("Restaurant") @multiline() restaurant = "…";
  @section("Spa") @multiline() spa = "…";
  @section("Excursions") @multiline() excursions = "…";
  @section("Departure") @multiline() departure = "…";
}
