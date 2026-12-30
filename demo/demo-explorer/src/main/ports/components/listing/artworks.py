# The Python twin (mateu-ui): the row's fields are the columns; each mixin adds one thing.
from dataclasses import dataclass
from typing import Annotated

from mateu_ui.uidl import Filterable, Listing, Searchable, Status, page_size, title, ui

TONES = {"On display": "SUCCESS", "On loan": "INFO", "In conservation": "WARNING"}


@dataclass
class Artwork:
    title: str = ""
    artist: str = ""
    year: int = 0
    status: Annotated[str, Status(TONES)] = ""


class ArtworkFilters:
    artist: str | None = None


ROWS = [
    Artwork("The Starry Night", "Vincent van Gogh", 1889, "On display"),
    Artwork("Sunflowers", "Vincent van Gogh", 1888, "On loan"),
    Artwork("Las Meninas", "Diego Velázquez", 1656, "On display"),
    Artwork("The Kiss", "Gustav Klimt", 1908, "In conservation"),
    Artwork("Water Lilies", "Claude Monet", 1916, "On display"),
    Artwork("Girl with a Pearl Earring", "Johannes Vermeer", 1665, "On loan"),
    Artwork("The Night Watch", "Rembrandt", 1642, "In conservation"),
    Artwork("The Garden of Earthly Delights", "Hieronymus Bosch", 1500, "On display"),
]


@ui("artworks")
@title("Artworks")
@page_size(5)
class Artworks(Listing[Artwork], Searchable, Filterable[ArtworkFilters]):
    # Mateu sorts and pages what is returned
    def search(self, request, http=None):
        text = (request.search_text or "").lower()
        artist = (self.filters(request).artist or "").lower()
        return [
            r for r in ROWS
            if text in f"{r.title} {r.artist}".lower() and artist in r.artist.lower()
        ]
