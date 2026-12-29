// Open Rooms and Guests from a kiosk without navigation chrome.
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

@ui("/kiosk")
@app("Kiosk", { chromeless: true })
export class KioskApp {
  @menuItem({ label: "Rooms", view: RoomsPage })
  rooms(): void {}
  @menuItem({ label: "Guests", view: GuestsPage })
  guests(): void {}

  globalSearch(searchText = "") {
    const hits = [{ label: "Ada Lovelace", description: "Room 214", route: "/guests", group: "Guests" }];
    return hits.filter(h => h.label.toLowerCase().includes(searchText.toLowerCase()));
  }
}
