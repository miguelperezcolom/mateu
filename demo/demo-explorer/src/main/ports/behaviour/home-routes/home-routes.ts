// Start on Guests even though Rooms comes first.
import { app, ui, title, AppVariant, type AppShell } from "@mateu-io/server";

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

@ui("/home-routes")
@app("Concierge")
export class ConciergeApp {
  getApp(): AppShell {
    return {
      title: "Concierge", variant: AppVariant.MENU_ON_TOP, homeRoute: "/guests",
      menu: [
        { label: "Rooms", route: "/rooms" },
        { label: "Guests", route: "/guests" }
      ]
    };
  }
}
