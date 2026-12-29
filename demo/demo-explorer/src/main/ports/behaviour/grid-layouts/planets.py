# Compare the same eight planets as cards, a list and a master-detail view.
from dataclasses import dataclass
from mateu_ui.uidl import Listing, ListingData, title, ui


@dataclass
class Planet:
    name: str = ""
    type: str = ""
    distance_au: float = 0.0
    moons: int = 0


ROWS = [
    Planet("Mercury", "Rocky", 0.39, 0),
    Planet("Venus", "Rocky", 0.72, 0),
    Planet("Earth", "Rocky", 1.0, 1),
    Planet("Mars", "Rocky", 1.52, 2),
    Planet("Jupiter", "Gas giant", 5.2, 95),
    Planet("Saturn", "Gas giant", 9.54, 146),
    Planet("Uranus", "Ice giant", 19.2, 28),
    Planet("Neptune", "Ice giant", 30.06, 16),
]


@ui("grid-layouts")
@title("Planets as cards")
class Planets(Listing[Planet]):
    def search(self, request, http=None):
        return ListingData.of(ROWS)

    def grid_layouts(self):
        return ["cards", "list", "masterDetail"]
