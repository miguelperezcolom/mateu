# Open the command center and jump to Rooms with RMS.
from mateu_ui.uidl import app, menu_item, read_only, title, ui, app_shortcut, GlobalSearchResult, GlobalSearchSupplier


@ui("/rooms")
@title("Rooms")
@read_only
class Rooms:
    hint: str = "Open the command center with the round button at the bottom right."


@ui("/guests")
@title("Guests")
@read_only
class Guests:
    hint: str = "Reached through the command center."


@app("Command center demo", command_center=True)
@app_shortcut(route="/rooms", label="Rooms", code="RMS")
class CommandCenterDemoApp(GlobalSearchSupplier):
    @menu_item("Rooms")
    def rooms(self) -> Rooms:
        return Rooms()

    @menu_item("Guests")
    def guests(self) -> Guests:
        return Guests()

    def global_search(self, search_text: str) -> list[GlobalSearchResult]:
        hits = [
            GlobalSearchResult("Room 204", "Sea view, double", "/rooms", "Rooms"),
            GlobalSearchResult("Ada Lovelace", "Checked in, room 204", "/guests", "Guests"),
        ]
        return [r for r in hits if (search_text or "").lower() in r.label.lower()]
