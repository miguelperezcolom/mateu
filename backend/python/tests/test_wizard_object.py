"""An object in a step of a wizard is the form of its fields, as in any other page: what its inputs read is in the
answer's state under the names they have (``address-city``), and what is typed in them reaches the object."""
from __future__ import annotations

import json
import sys
from typing import Annotated

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import Step, Wizard, ui


class WoAddress:
    street: str = ""
    city: str = ""


def _palma() -> WoAddress:
    one = WoAddress()
    one.street, one.city = "Sol", "Palma"
    return one


@ui("wo-wizard")
class WoWizard(Wizard):
    address: Annotated[WoAddress, Step(1)] = None
    note: Annotated[str, Step(2)] = ""

    def __init__(self):
        self.address = _palma()


def ask(action, state):
    return SyncHandler(MateuRegistry(sys.modules[__name__])).handle(RunActionRq(
        route="wo-wizard", consumed_route="wo-wizard", action_id=action, server_side_type=type_name(WoWizard), component_state=state))


def test_its_fields_are_drawn_filled_and_what_is_typed_reaches_it():
    fragment = ask("", {}).fragments[0]
    drawn = json.dumps(fragment.component.model_dump(by_alias=True), default=str)
    assert '"fieldId": "address-city"' in drawn and '"fieldId": "address"' not in drawn
    assert (fragment.state["address-city"], fragment.state["address"]["street"]) == ("Palma", "Sol")
    typed = ask("next", {**fragment.state, "address-city": "Inca"}).fragments[0].state
    back = ask("back", typed).fragments[0].state
    assert (back["address-city"], back["address-street"]) == ("Inca", "Sol")
