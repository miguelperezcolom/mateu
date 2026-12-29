// Open the command center and jump to Rooms with RMS.
import { app, readOnly, title, ui } from "@mateu-io/server";

@ui("/rooms") @title("Rooms") @readOnly()
export class Rooms { hint = "Open the command center with the round button at the bottom right."; }

@ui("/guests") @title("Guests") @readOnly()
export class Guests { hint = "Reached through the command center."; }

@ui("/command-center")
@app("Command center demo", { commandCenter: true })
export class CommandCenterDemoApp {
  getApp() {
    return {
      menu: [{ label: "Rooms", route: "/rooms" }, { label: "Guests", route: "/guests" }],
      shortcuts: [
        { route: "/rooms", label: "Rooms", code: "RMS" },
      ],
    };
  }
  globalSearch(searchText = "") {
    const hits = [
      { label: "Room 204", description: "Sea view, double", route: "/rooms", group: "Rooms" },
      { label: "Ada Lovelace", description: "Checked in, room 204", route: "/guests", group: "Guests" },
    ];
    return hits.filter(r => r.label.toLowerCase().includes(searchText.toLowerCase()));
  }
}
