// Navigate with Alt+1 and Alt+2 and sync with Alt+S.
import { app, readOnly, title, ui, action, Message } from "@mateu-io/server";

@ui("/arrivals") @title("Arrivals") @readOnly()
export class Arrivals { hint = "Alt+2 → Departures, Alt+S → sync, ? → the list of shortcuts."; }

@ui("/departures") @title("Departures") @readOnly()
export class Departures { hint = "Alt+1 → Arrivals."; }

@ui("/app-shortcuts")
@app("App shortcuts demo", { commandCenter: true })
export class ShortcutsDemoApp {
  getApp() {
    return {
      menu: [{ label: "Arrivals", route: "/arrivals" }, { label: "Departures", route: "/departures" }],
      shortcuts: [
        { key: "alt+1", route: "/arrivals", label: "Arrivals", code: "ARR" },
        { key: "alt+2", route: "/departures", label: "Departures", code: "DEP" },
        { key: "alt+s", actionId: "syncNow", label: "Sync now", code: "SYNC" },
      ],
    };
  }
  @action() syncNow() { return Message.success("Synced (Alt+S)"); }
}
