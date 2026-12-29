# Filter hotels by nightly price, opening date and board.
from dataclasses import dataclass
from datetime import date
from enum import Enum
from mateu_ui.uidl import DateRange, Filterable, Listing, NumberRange, title, ui


class Board(Enum):
    ROOM_ONLY, BREAKFAST, HALF_BOARD, ALL_INCLUSIVE = "ROOM_ONLY", "BREAKFAST", "HALF_BOARD", "ALL_INCLUSIVE"


@dataclass
class Hotel:
    name: str
    price: float
    opened_on: date
    board: Board


class Filters:
    price: NumberRange | None = None
    opened_on: DateRange | None = None
    board: set[Board] | None = None


HOTELS = [
    Hotel("Sea Breeze", 89, date.fromisoformat("2015-05-01"), Board.BREAKFAST),
    Hotel("Old Town Inn", 65, date.fromisoformat("1998-03-12"), Board.ROOM_ONLY),
    Hotel("Palm Resort", 210, date.fromisoformat("2021-06-20"), Board.ALL_INCLUSIVE),
    Hotel("Harbour View", 140, date.fromisoformat("2010-09-09"), Board.HALF_BOARD),
    Hotel("Mountain Lodge", 120, date.fromisoformat("2005-11-30"), Board.HALF_BOARD),
]


@ui("stereotype-ranges")
@title("Hotels")
class HotelFinder(Listing[Hotel], Filterable[Filters]):
    def search(self, request, http=None):
        f = self.filters(request)
        return [h for h in HOTELS if (not f.price or f.price.contains(h.price))
                and (not f.opened_on or f.opened_on.contains(h.opened_on))
                and (not f.board or h.board in f.board)]
