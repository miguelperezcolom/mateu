"""The sort field of a listing query names a field of the row the caller sees — never a method to
run, never a restricted column under another spelling (Java's CrudStore.readProperty ran
``archive()`` for ``sort: archive`` and sorted by ``getSalary`` / ``Salary``). This port was not
affected: the engine sorts by a map of the caller's visible row fields. The tests pin it. (The
port has no default text search of its own — ``fetch(search)`` is the application's — so Java's
"text search matches restricted values" has no counterpart here.)"""

import sys
from typing import Annotated

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import Crud, EyesOnly, Identity, ui

CALLS: list[str] = []


class Employee:
    id: str = ""
    name: str = ""
    salary: Annotated[int, EyesOnly(roles=["hr"])] = 0

    def __init__(self, id="", name="", salary=0):
        self.id, self.name, self.salary = id, name, salary

    def archive(self):
        CALLS.append("archive " + self.id)
        return self.id

    def get_salary(self):
        CALLS.append("get_salary " + self.id)
        return self.salary


ALL = [Employee("1", "Ada", 91234), Employee("2", "Bob", 50), Employee("3", "Cy", 70000)]


@ui("restricted-employees")
class Employees(Crud[Employee]):
    def fetch(self, search):
        return list(ALL)


MODULE = sys.modules[__name__]


def search(roles, state):
    CALLS.clear()
    handler = SyncHandler(
        MateuRegistry(MODULE), identity_provider=lambda: Identity(roles=tuple(roles), name="u")
    )
    response = handler.handle(RunActionRq(
        route="/restricted-employees", consumed_route="/restricted-employees",
        server_side_type=type_name(Employees), action_id="search",
        initiator_component_id="c1", component_state=state,
    ))
    return [row["id"] for row in response.fragments[0].data["crud"]["page"]["content"]]


@pytest.mark.parametrize("field", ["salary", "Salary", "getSalary", "get_salary", "SALARY"])
def test_sorting_by_a_restricted_column_under_any_spelling_orders_nothing(field):
    for key in ("field", "fieldId"):
        assert search([], {"sort": [{key: field, "direction": "ascending"}]}) == ["1", "2", "3"]
    assert CALLS == []


def test_a_caller_who_may_read_the_column_sorts_by_it():
    assert search(["hr"], {"sort": [{"field": "salary", "direction": "ascending"}]}) == ["2", "3", "1"]


@pytest.mark.parametrize("field", ["archive", "__class__", "__init__", "get_salary"])
def test_a_sort_field_naming_a_method_runs_nothing(field):
    assert search(["hr"], {"sort": [{"field": field, "direction": "descending"}]}) == ["1", "2", "3"]
    assert CALLS == []
