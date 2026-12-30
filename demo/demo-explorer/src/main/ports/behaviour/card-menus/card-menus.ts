// Group destinations into cards under Quick access.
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

@ui("/card-menus")
@app("Front office")
export class FrontOfficeApp {
  getApp(): AppShell {
    return {
      title: "Front office", variant: AppVariant.MENU_ON_TOP, homeRoute: "/rooms",
      menu: [
        { label: "Rooms", route: "/rooms" },
        { label: "Quick access", route: "/quick", display: "cards", submenus: [
          { label: "Room plan", route: "/rooms", description: "Who is in which room" },
          { label: "Guest list", route: "/guests", description: "Today's arrivals and departures" },
          { label: "Billing", route: "/billing", description: "Two destinations, shown as the card's actions",
            submenus: [{ label: "Folios", route: "/rooms" }, { label: "Invoices", route: "/guests" }] }
        ] }
      ]
    };
  }
}
