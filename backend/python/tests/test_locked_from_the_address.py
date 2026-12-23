"""conformance/who-sees-what/places.json, ``address``: a field locked for the caller does not take its value from
the address, that anybody writes, to have it stored."""

import json
import pathlib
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


@pytest.mark.parametrize("held,says", [(0, "0"), (None, "7")])
def test_a_zero_is_a_value_the_address_does_not_replace(tmp_path, monkeypatch, held, says):
    """What a list of the page is about, when the server has a zero there; when it has nothing the address says it."""
    from mateu_ui.uidl import Crud

    class LocatedOrdersOfNumber(Crud[LocatedOrder]):
        num: int = None

        def fetch(self, search):
            return []

        def get(self, id):
            return None

        def save(self, record):
            pass

        def delete(self, id):
            pass

    class LocatedNumberPage:
        num: int = held
        orders: LocatedOrdersOfNumber = None

        @button
        def store(self):
            return Message(f"stored num={self.num}.")

    for cls in (LocatedOrdersOfNumber, LocatedNumberPage):
        cls.__qualname__ = cls.__name__
        monkeypatch.setitem(globals(), cls.__name__, cls)
    monkeypatch.setattr(saves, "__name__", __name__)
    files = {
        "routes.yaml": f"type: Routes\nroutes:\n  - {{route: 'at-num/:num', viewModel: '{__name__}.LocatedNumberPage', layout: num-page.yaml}}\n",
        "num-page.yaml": "layout:\n  type: VerticalLayout\n  content:\n    - {type: FormField, id: num, dataType: integer, readOnlyUnless: {roles: [boss]}}\n",
    }
    ask: Any = saves._server(tmp_path, monkeypatch, {"class": "page", "files": files}, "LocatedNumberPage")
    assert f"stored num={says}." in json.dumps(ask("staff", "/at-num/7", "store", {}))
