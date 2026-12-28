// Group the reports in a left-hand menu.
import { app, menuItem, ui, title } from "@mateu-io/server";

@ui("/rooms")
@title("Rooms")
export class RoomsPage {
  room = "214";
  status = "Ready";
}

@ui("/guests")
@title("Guests")
export class GuestsPage {
  guest = "Ada Lovelace";
}

@ui("/shell-variants")
@app("Menu on the left", { variant: "MENU_ON_LEFT" })
export class ShellApp {
  @menuItem({ label: "Rooms", view: RoomsPage })
  rooms(): void {}
  @menuItem({ label: "Guests", view: GuestsPage })
  guests(): void {}
  @menuItem({ label: "Occupancy", group: "Reports", view: RoomsPage })
  occupancy(): void {}
  @menuItem({ label: "Arrivals", group: "Reports", view: GuestsPage })
  arrivals(): void {}
}
