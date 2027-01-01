"""A navigable listing keeps the groups of a hand-written search, as a plain one does."""

from typing import Annotated

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import GroupBy, Listing, Navigable, title, ui


class Guest:
    id: str = ""
    movement: Annotated[str, GroupBy()] = ""

    def __init__(self, id: str = "", movement: str = ""):
        self.id = id
        self.movement = movement


@ui("/today")
@title("Today")
class Today(Listing[Guest], Navigable[Guest, str]):
    def search(self, request, http=None):
        return [Guest("1", "Arrivals"), Guest("2", "Arrivals"), Guest("3", "Departures")]

    def view(self, id, http=None):
        return Guest(id, "Arrivals")


def test_a_navigable_listing_counts_its_groups():
    registry = MateuRegistry(Today)
    increment = SyncHandler(registry).handle(RunActionRq(
        route="/today", action_id="search", server_side_type=type_name(Today)))

    groups = increment.fragments[0].data["crud"]["groups"]

    assert [(g["value"], g["count"]) for g in groups] == [("Arrivals", 2), ("Departures", 1)]
