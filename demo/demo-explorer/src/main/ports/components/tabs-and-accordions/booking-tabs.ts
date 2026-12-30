// Fields with the same tab name share a panel.
import { tab, title, ui } from "@mateu-io/server";

@ui("booking-tabs")
@title("Booking")
export class BookingTabs {
  @tab("Stay") guest = "Ada Lovelace";
  @tab("Stay") room = "102";
  @tab("Contact") email = "ada@example.com";
}
