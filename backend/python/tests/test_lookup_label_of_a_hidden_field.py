"""The label of a Lookup() field travels only with a field the caller may read (Java's
LookupLabelOfAHiddenFieldSyncTest)."""

import sys
from typing import Annotated

from mateu_ui.core.registry import MateuRegistry
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import EyesOnly, Listing, ListingData, Lookup, ui


class Member:
    name: str = ""
    team_id: Annotated[str, Lookup()] = ""
    boss_id: Annotated[str, Lookup(), EyesOnly(roles=["boss"])] = ""

    def __init__(self, name="", team_id="", boss_id=""):
        self.name, self.team_id, self.boss_id = name, team_id, boss_id


@ui("/hidden-lookup")
class Members(Listing[Member]):
    def search(self, request, http=None):
        return ListingData([Member("Ana", "t-2", "b-1")], total_elements=1, page_size=1)

    def label(self, field_name, id):
        return "Billing" if id == "t-2" else "Secret Boss"


def test_a_hidden_lookup_sends_neither_its_id_nor_its_label():
    handler = SyncHandler(MateuRegistry(sys.modules[__name__]))
    answer = handler.handle(RunActionRq(route="/hidden-lookup", action_id="search"))
    rows = str(answer.model_dump(by_alias=True, mode="json"))
    assert "Billing" in rows
    assert "b-1" not in rows
    assert "Secret Boss" not in rows
