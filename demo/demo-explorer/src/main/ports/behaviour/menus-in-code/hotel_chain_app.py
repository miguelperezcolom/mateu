# Compute the Hotels menu and bind each hotel code to the same record page.
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.dtos import MenuItem
from mateu_ui.uidl import AppVariant, MenuSupplier, app, read_only


@app("Hotel chain", variant=AppVariant.MENU_ON_LEFT)
class HotelChainApp(MenuSupplier):
    def menu(self):
        hotels = ["Palma", "Ibiza", "Lisbon"]
        links = [MenuItem(label=h, route="/hotels/" + h.lower(), server_side_type="") for h in hotels]
        return [MenuItem(label=f"Hotels ({len(hotels)})", route="/hotels", server_side_type="", submenus=links)]


@read_only
class HotelPage:
    code: str = ""
    rooms: str = "120"


class HotelRoutes(RouteEntrySupplier):
    def routes(self):
        return [RouteEntry(route="hotels/:code", view_model=f"{__name__}.HotelPage")]
