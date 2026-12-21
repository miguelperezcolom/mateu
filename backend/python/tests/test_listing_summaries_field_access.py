"""What a listing says ABOUT a column the caller may not read is that column's data too. A row's
``EyesOnly`` field is not drawn, sent, sorted or filtered by — and neither is its ``Aggregate``
total, the ``GroupBy`` groups keyed by its values, the ``@summary`` band computed by it, nor the
name of the hidden group column in the listing's metadata (Java's
ListingSummariesFieldAccessSyncTest). And a sort by a PATH into a restricted field
(``badge.code``) does not reach the listing's search (Java's ListingQueryGuard)."""

import sys
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import Aggregate, AggregateFunction, Crud, EyesOnly, GroupBy, Identity, Listing, summary, ui


class Emp:
    id: str = ""
    name: str = ""
    age: Annotated[int, Aggregate(AggregateFunction.sum)] = 0
    salary: Annotated[int, EyesOnly(roles=["hr"]), Aggregate(AggregateFunction.sum)] = 0

    def __init__(self, id="", name="", age=0, salary=0):
        self.id, self.name, self.age, self.salary = id, name, age, salary


class Graded:
    id: str = ""
    name: str = ""
    band: Annotated[str, EyesOnly(roles=["hr"]), GroupBy()] = ""

    def __init__(self, id="", name="", band=""):
        self.id, self.name, self.band = id, name, band


@summary(by="band")
class Banded:
    id: str = ""
    name: str = ""
    band: Annotated[str, EyesOnly(roles=["hr"])] = ""
    bonus: Annotated[int, Aggregate(AggregateFunction.sum)] = 7

    def __init__(self, id="", name="", band=""):
        self.id, self.name, self.band = id, name, band


@ui("sum-emps")
class Emps(Crud[Emp]):
    def fetch(self, search):
        return [Emp("1", "Ana", 30, 41111), Emp("2", "Bea", 40, 52222)]


@ui("sum-graded")
class GradedCrud(Crud[Graded]):
    def fetch(self, search):
        return [Graded("1", "Ana", "BAND-SECRET-A"), Graded("2", "Bea", "BAND-SECRET-B")]


@ui("sum-banded")
class BandedCrud(Crud[Banded]):
    def fetch(self, search):
        return [Banded("1", "Ana", "BAND-SECRET-A"), Banded("2", "Bea", "BAND-SECRET-B")]


class Badge:
    code: str = ""


class Holder:
    id: str = ""
    name: str = ""
    badge: Annotated[Badge | None, EyesOnly(roles=["hr"])] = None


SEEN = {}


@ui("sum-holders")
class Holders(Listing[Holder]):
    def search(self, request, http=None):
        SEEN["sort"] = [s.field for s in request.pageable.sort]
        return []


MODULE = sys.modules[__name__]


def answer(type_, route, roles, action="search", state=None):
    handler = SyncHandler(MateuRegistry(MODULE), identity_provider=lambda: Identity(roles=tuple(roles), name="u"))
    return handler.handle(RunActionRq(
        route=route, consumed_route=route, server_side_type=type_name(type_), action_id=action,
        initiator_component_id="c1", component_state=state or {},
    )).model_dump_json()


@pytest.mark.parametrize("action", ["search", ""])
def test_the_total_of_a_restricted_column_is_not_sent(action):
    json = answer(Emps, "/sum-emps", [], action)
    assert "93333" not in json and "salary" not in json.lower()
    if action == "search":
        assert "70" in json  # the visible column keeps its total
        assert "93333" in answer(Emps, "/sum-emps", ["hr"], action)


@pytest.mark.parametrize("type_, route", [(GradedCrud, "/sum-graded"), (BandedCrud, "/sum-banded")])
@pytest.mark.parametrize("action", ["search", ""])
def test_no_group_or_band_keyed_by_a_restricted_column_is_sent_nor_is_it_named(type_, route, action):
    json = answer(type_, route, [], action)
    assert "BAND-SECRET" not in json
    assert '"band"' not in json and "'band'" not in json
    assert "BAND-SECRET-A" in answer(type_, route, ["hr"], "search")


@pytest.mark.parametrize("field", ["badge.code", "badge", "badge.code.x"])
def test_a_sort_by_a_path_into_a_restricted_field_does_not_reach_the_search(field):
    answer(Holders, "/sum-holders", [], state={"sort": [{"field": field, "direction": "ascending"}, {"field": "name", "direction": "ascending"}]})
    assert SEEN["sort"] == ["name"]
    answer(Holders, "/sum-holders", ["hr"], state={"sort": [{"field": field, "direction": "ascending"}]})
    assert SEEN["sort"] == [field]
