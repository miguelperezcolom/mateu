"""conformance/who-sees-what/places.json, ``address``: a field locked for the caller does not take its value from
the address, that anybody writes, to have it stored."""

import json
import pathlib
import re
from typing import Annotated, Any

import pytest

from mateu_ui.uidl import Message, ReadOnlyUnless, button

from . import test_untouched_saves as saves

ADDRESS = json.loads((pathlib.Path(__file__).parents[3] / "conformance/who-sees-what/places.json").read_text())["address"]


class LocatedPage:
    open: str = ""
    parent: str = ""
    fixed: str = "server"
    memo: str = ""

    @button
    def store(self):
        return Message(f"stored parent={self.parent}; fixed={self.fixed}; memo={self.memo}.")


class LocatedCodedPage:
    open: str = ""
    parent: Annotated[str, ReadOnlyUnless(roles=("boss",))] = ""
    fixed: Annotated[str, ReadOnlyUnless(roles=("boss",))] = "server"
    memo: Annotated[str, ReadOnlyUnless(roles=("boss",))] = ""

    @button
    def store(self):
        return Message(f"stored parent={self.parent}; fixed={self.fixed}; memo={self.memo}.")


@pytest.mark.parametrize("page", [LocatedPage, LocatedCodedPage])
@pytest.mark.parametrize("route", ADDRESS["asks"])
def test_the_address_does_not_write_what_is_locked(tmp_path, monkeypatch, page, route):
    said = ADDRESS["code" if page is LocatedCodedPage else "files"]
    files = {n: t.replace("{page}", f"{__name__}.{page.__name__}") for n, t in said.items()}
    monkeypatch.setattr(saves, "__name__", __name__)
    ask: Any = saves._server(tmp_path, monkeypatch, {"class": "page", "files": files}, page.__name__)
    assert "fixed" in json.dumps(ask("staff", ADDRESS["at"], "", {}))
    assert ADDRESS["stored"] in json.dumps(ask("staff", route, "store", dict(ADDRESS["state"])))
    assert ADDRESS["changed"] in json.dumps(ask("boss", route, "store", dict(ADDRESS["state"])))


class LocatedOrder:
    id: str = ""
    name: str = ""
    parent: str = ""


@pytest.mark.parametrize("held,saved", [("7", "7"), ("", ""), (0, 0), (None, "8")])
def test_a_record_with_a_parent_is_not_taken_to_another(tmp_path, monkeypatch, held, saved):
    """Saved in the crud of another parent of the address by a user who may not change it."""
    from mateu_ui.uidl import Crud, ui

    stored = []

    @ui("located-orders")
    class LocatedOrders(Crud[LocatedOrder]):
        parent: str = None

        def fetch(self, search):
            return []

        def get(self, id):
            one = LocatedOrder()
            one.id, one.name, one.parent = id, "n", held
            return one

        def save(self, record):
            stored.append(record.parent)

        def delete(self, id):
            pass

    LocatedOrders.__qualname__ = "LocatedOrders"
    monkeypatch.setitem(globals(), "LocatedOrders", LocatedOrders)
    monkeypatch.setattr(saves, "__name__", __name__)
    files = {
        "routes.yaml": f"type: Routes\nroutes:\n  - {{route: order-page, viewModel: '{__name__}.LocatedOrder', layout: order-page.yaml}}\n"
        f"  - {{route: 'cust/:parent/orders', viewModel: '{__name__}.LocatedOrders'}}\n",
        "order-page.yaml": ADDRESS["files"]["located-page.yaml"],
    }
    ask: Any = saves._server(tmp_path, monkeypatch, {"class": "page", "files": files}, "LocatedOrders")
    answer = ask("staff", "/cust/8/orders/5/edit", "save", {"id": "5", "name": "m", "parent": "9"})
    assert stored == [saved], answer


def _lists(node: Any, cls: str, out: list) -> list:
    if isinstance(node, dict):
        if node.get("type") == "ServerSide" and node.get("serverSideType") == cls:
            out.append(node)
        for value in node.values():
            _lists(value, cls, out)
    elif isinstance(node, list):
        for value in node:
            _lists(value, cls, out)
    return out


@pytest.mark.parametrize("declared", [*ADDRESS["lists"]["declared"], ADDRESS["lists"]["kept"]])
def test_the_list_of_a_page_is_about_what_its_address_says(tmp_path, monkeypatch, declared):
    from mateu_ui.uidl import Crud, Subresource, ui

    kind = str if declared == "" else int
    said = ADDRESS["lists"]

    @ui("located-orders-of")
    class LocatedOrdersOf(Crud[LocatedOrder]):
        num: kind = None  # type: ignore[valid-type]

        def fetch(self, search):
            one = LocatedOrder()
            one.id, one.name = "1", f"row of {self.num}"
            return [one]

        def get(self, id):
            return None

        def save(self, record):
            pass

        def delete(self, id):
            pass

    class LocatedNumber:
        num: kind = declared  # type: ignore[valid-type]

    class LocatedListPage(LocatedNumber):
        orders: Annotated[LocatedOrdersOf, Subresource()] = None

        @button
        def store(self):
            return Message(f"stored num={self.num}.")

    for cls in (LocatedOrdersOf, LocatedNumber, LocatedListPage):
        cls.__qualname__ = cls.__name__
        monkeypatch.setitem(globals(), cls.__name__, cls)
    monkeypatch.setattr(saves, "__name__", __name__)
    files = {n: t.replace("{page}", f"{__name__}.LocatedListPage").replace("{base}", f"{__name__}.LocatedNumber") for n, t in said["files"].items()}
    ask: Any = saves._server(tmp_path, monkeypatch, {"class": "page", "files": files}, "LocatedListPage")

    def shown(route: str) -> tuple[str, str]:
        answer = ask("staff", route, "", {})
        rows = []
        for island in _lists(answer, f"{__name__}.LocatedOrdersOf", []):
            found = ask("staff", island["route"], "search", island.get("initialData") or {}, kind=island["serverSideType"])
            rows += re.findall(r"row of (\w*)", json.dumps(found))
        stored = json.dumps(ask("staff", route, "store", {"num": "9"}))
        return (rows or ["no list"])[0], re.findall(r"stored num=(\w*)\.", stored)[0]

    about = "7" if declared != said["kept"] else str(declared)
    for route in said["asks"]:
        assert shown(route) == (about, about), route
    # with no parameter in the route the query says nothing
    assert shown(said["open"])[1] == str("" if declared == "" else declared)
