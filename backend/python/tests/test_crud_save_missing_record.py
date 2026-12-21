"""A save at a route naming a record that is not stored edits nothing: it is refused with the
text Java and .NET answer ("This record no longer exists…"), never inserted. It used to be saved
as a NEW record under the route's id — through the edit gate, so a crud whose ``can_create()`` is
False created records, held only to what an EDIT form locks (Java's
``FilteredAutoCrud.toEditedEntity``, .NET's ``CrudSave``)."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import Crud, UserFacingException, ui  # noqa: E402


class Part:
    id: str = ""
    name: str = ""

    def __init__(self, id="", name=""):
        self.id, self.name = id, name


STORE: dict[str, Part] = {}


class _Parts(Crud[Part]):
    def fetch(self, search):
        return list(STORE.values())

    def get(self, id):
        return STORE.get(id)

    def save(self, entity):
        STORE[entity.id] = entity

    def delete(self, id):
        STORE.pop(id, None)


@ui("missing-parts")
class Parts(_Parts):
    pass


@ui("missing-parts-no-create")
class PartsNoCreate(_Parts):
    def can_create(self):
        return False


MODULE = sys.modules[__name__]


@pytest.fixture(autouse=True)
def _seed():
    STORE.clear()
    STORE["p1"] = Part("p1", "Bolt")


def save(crud_type, route: str, state: dict):
    return SyncHandler(MateuRegistry(MODULE)).handle(RunActionRq(
        route=route, consumed_route=route.rsplit("/", 2)[0],
        server_side_type=type_name(crud_type), action_id="save",
        initiator_component_id="c1", component_state=state,
    ))


@pytest.mark.parametrize("crud_type, base", [(Parts, "/missing-parts"), (PartsNoCreate, "/missing-parts-no-create")])
def test_a_save_at_a_record_that_is_not_stored_is_refused_and_inserts_nothing(crud_type, base):
    with pytest.raises(UserFacingException) as refused:
        save(crud_type, f"{base}/ghost/edit", {"name": "Forged"})
    assert refused.value.message == (
        "This record no longer exists. Reload the list to see the current records."
    )
    assert list(STORE) == ["p1"]


def test_a_save_at_a_stored_record_still_saves():
    save(Parts, "/missing-parts/p1/edit", {"name": "Nut"})
    assert STORE["p1"].name == "Nut"
