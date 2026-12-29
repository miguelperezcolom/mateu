# Both routes share the view and pin different channels.
from mateu_ui.uidl import read_only, title
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.uidl import read_only, title


@title("Rate quote")
@read_only
class RateQuote:
    hotel: str = ""  # from the path: rates/:hotel
    currency: str = ""  # a default the query string may override
    nights: int = 0  # a default the query string may override
    channel: str = ""  # pinned by the route


@title("Rate quote")
@read_only
class RateQuote:
    hotel: str = ""
    currency: str = ""
    nights: int = 0
    channel: str = ""


class RateRoutes(RouteEntrySupplier):
    def routes(self) -> list[RouteEntry]:
        return [
            RouteEntry(
                route="rates/web/:hotel",
                view_model=f"{__name__}.RateQuote",
                fixed_params={"channel": "web"},
                default_params={"currency": "EUR", "nights": 1},
            ),
            RouteEntry(
                route="rates/agents/:hotel",
                view_model=f"{__name__}.RateQuote",
                fixed_params={"channel": "travel agents"},
                default_params={"currency": "EUR", "nights": 1},
            ),
        ]
