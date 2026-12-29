# Navigate with Alt+1 and Alt+2 and sync with Alt+S.
from mateu_ui.uidl import app, menu_item, read_only, title, ui, app_shortcut, Message, action


@ui("/arrivals")
@title("Arrivals")
@read_only
class Arrivals:
    hint: str = "Alt+2 → Departures, Alt+S → sync, ? → the list of shortcuts."


@ui("/departures")
@title("Departures")
@read_only
class Departures:
    hint: str = "Alt+1 → Arrivals."


@app("App shortcuts demo", command_center=True)
@app_shortcut(key="alt+1", route="/arrivals", label="Arrivals", code="ARR")
@app_shortcut(key="alt+2", route="/departures", label="Departures", code="DEP")
@app_shortcut(key="alt+s", action_id="syncNow", label="Sync now", code="SYNC")
class ShortcutsDemoApp:
    @menu_item("Arrivals")
    def arrivals(self) -> Arrivals:
        return Arrivals()

    @menu_item("Departures")
    def departures(self) -> Departures:
        return Departures()

    @action
    def sync_now(self) -> Message:
        return Message.success("Synced (Alt+S)")
