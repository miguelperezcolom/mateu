# Open the detail of a selected room using its identifier.
from dataclasses import dataclass
from mateu_ui.uidl import Listing, ListingData, title, ui, Navigable


@dataclass
class Room:
    id: str = ""
    type: str = ""
    status: str = ""


ROWS = [
    Room("101", "Single", "Ready"),
    Room("214", "Sea-view double", "Occupied"),
    Room("305", "Suite", "Cleaning"),
]


@ui("row-route")
@title("Rooms")
class RoomList(Listing[Room], Navigable[Room, str]):
    def search(self, request, http=None):
        return ListingData.of(ROWS)

    def view(self, id, http=None):
        return next(r for r in ROWS if r.id == id)
