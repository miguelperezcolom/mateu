"""An entry of the History about a field its reader may not see is left out whole, whatever they ask for:
Java AuditedFieldsSyncTest, .NET AuditedFieldsTests, TypeScript auditedFields.test.ts."""

from __future__ import annotations

import json
import sys
from datetime import datetime
from typing import Annotated

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.requests import Request

from mateu_ui.fastapi import add_mateu
from mateu_ui.uidl import (
    AuditEntry,
    Auditable,
    AutoEditableView,
    Crud,
    EyesOnly,
    Identity,
    Label,
    Listing,
    ListingData,
    Navigable,
    ReadOnlyUnless,
    ui,
)

ANY = datetime(2026, 1, 1)
BOSS = EyesOnly(roles=("boss",))
HIDDEN = [
    "own", " OWN ", "Own", "Yearly pay", "yearly pay", "pay", "address.street", "address.name", "Address.Street",
    "address-street", "Address / Street name", "street", "vault", "vault.code", "vault[0].code", "code",
    "order", "order.old", "lines[2].price", "lines.2.price", "/lines/2/price", "lines-2-price", "lines.P-1.price",
    "lines[*].price", "$.lines[2].price", "price", "$.own", "/own", "Guest.own", "own.open", "own[0]", "own:", "own *",
    "'own'", "P-1: own", "address['street']", "address->street", "address:street", "Guest/address/street",
    "/vault/0/code",
]
SHOWN = [
    "vaultCode", "vault_code", "Vault code",
    "lines", "lines[2]", "lines.2.qty", "lines.P-1.qty", "orderId", "order_id", "order-id", "Order id", "order-date",
    "Guest.order-id", "$.address.city", "open", "Open", "fixed", "address.city", "address", "name", "P-1 own", "last-own", None,
]


def about(field, value, when=ANY):
    return AuditEntry(when, f"who-{value}", "update", field, f"old-{value}", f"new-{value}")


def entries():
    return [about(f, f"HUSH{i}") for i, f in enumerate(HIDDEN)] + [about(f, f"SEEN{i}") for i, f in enumerate(SHOWN)]


class Address:
    city: str = ""
    street: Annotated[str, Label("Street name"), BOSS] = ""
    name: Annotated[str, BOSS] = ""


class Place:
    city: str = ""
    street: str = ""


class Line:
    qty: str = ""
    price: Annotated[str, BOSS] = ""


class Vault:
    code: str = ""


class Guest:
    id: str = "1"
    name: str = ""
    open: str = ""
    fixed: Annotated[str, ReadOnlyUnless(roles=("boss",))] = ""
    own: Annotated[str, BOSS] = ""
    pay: Annotated[str, Label("Yearly pay"), BOSS] = ""
    address: Address = Address()
    vault: Annotated[Vault, BOSS] = Vault()
    order: Annotated[str, BOSS] = ""
    order_id: str = ""
    order_date: str = ""
    lines: list[Line] = []
    vault_code: str = ""


class Paid:
    id: str = "1"
    open: str = ""
    pay: Annotated[str, Label("${i18n.pay}"), BOSS] = ""
    extra: Annotated[str, Label("Bonus"), BOSS] = ""


class GuestRow:
    id: str = "1"
    name: str = ""


class Trail:
    rows: list = []
    asked: list = []
    searches: list = []
    manner: str = "well"


class Whole(Auditable):
    """A trail in memory: the framework pages it."""

    def history(self, search_text, filters, pageable, http=None):
        return ListingData.of(Trail.rows)


@ui("af-crud")
class AfCrud(Crud[Guest], Whole):
    def fetch(self, search):
        return []


@ui("af-paid")
class AfPaid(Crud[Paid], Whole):
    def fetch(self, search):
        return []


@ui("af-paged")
class AfPaged(Crud[Guest], Auditable):
    """One in a database: found, counted and paged by the application."""

    def fetch(self, search):
        return []

    def history(self, search_text, filters, pageable, http=None):
        Trail.asked.append(pageable)
        Trail.searches.append((search_text, filters.action, pageable.sort))
        found = [
            e for e in Trail.rows
            if search_text in str(e)
            and (not filters.field or e.field == filters.field)
            and (not filters.value or e.new_value == filters.value)
        ]
        if Trail.manner == "ignores the page":
            return ListingData(found, total_elements=len(found))
        if Trail.manner == "ignores the page, wrong total":
            return ListingData(found, total_elements=99_999)
        size = min(pageable.size, {"answers fewer than asked": 7, "caps the page": 9}[Trail.manner]) if Trail.manner in (
            "answers fewer than asked", "caps the page") else pageable.size
        total = {"says too few": 1, "says too many": 99_999}.get(Trail.manner, len(found))
        start = pageable.page * (pageable.size if Trail.manner == "caps the page" else size)
        return ListingData(found[start:start + size], total_elements=total)


@ui("af-listing")
class AfListing(Listing[GuestRow], Navigable[Guest, str], Whole):
    def search(self, request, http=None):
        return []

    def view(self, id):
        return Guest()


@ui("af-view")
class AfView(Guest, Whole):
    pass


@ui("af-edit")
class AfEdit(AutoEditableView[Guest], Whole):
    def load(self):
        return Guest()


@ui("af-file")
class AfFile(Whole):
    open: str = ""
    own: str = ""
    place: Place = Place()


@pytest.fixture
def ask(tmp_path, monkeypatch):
    (tmp_path / "translations").mkdir()
    (tmp_path / "translations" / "en.yaml").write_text("messages: {pay: Yearly wage}\n")
    (tmp_path / "translations" / "es.yaml").write_text("messages: {pay: Sueldo anual, Bonus: Prima}\n")
    (tmp_path / "routes.yaml").write_text(
        f"type: Routes\nroutes:\n  - {{route: p, viewModel: {__name__}.AfFile, layout: page.yaml}}\n"
    )
    (tmp_path / "page.yaml").write_text(
        "layout: {type: VerticalLayout, content: [{type: FormField, id: open, dataType: string}, "
        "{type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}]}\n"
    )
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    api = FastAPI()

    @api.middleware("http")
    async def who(request: Request, call_next):
        role = request.headers["x-role"]
        request.state.mateu_identity = Identity(name=role, roles=(role,))
        return await call_next(request)

    add_mateu(api, sys.modules[__name__], uploads_secret="s3cret")
    client = TestClient(api, raise_server_exceptions=False)
    types = {"/af-crud": "AfCrud", "/af-paged": "AfPaged", "/af-listing": "AfListing", "/af-view": "AfView",
             "/af-edit": "AfEdit", "/p": "AfFile", "/af-paid": "AfPaid", "/af-file": "AfFile"}

    def send(role, route, action_id="search", language=None, **state):
        said = client.post(
            f"/mateu/v3/sync{route}",
            content=json.dumps({
                "route": route, "consumedRoute": "_empty" if route == "/p" else route, "actionId": action_id,
                "serverSideType": f"{__name__}.{types[route]}",
                "componentState": {"size": 100, **state, "_mateuAuditHistory": True},
                "appState": {}, "parameters": {}, "initiatorComponentId": "x",
            }),
            headers={"content-type": "application/json", "x-role": role,
                     **({"accept-language": language} if language else {})},
        ).text
        fragments = json.loads(said).get("fragments") or [{}]
        crud = (fragments[0].get("data") or {}).get("crud") or {}
        page = crud.get("page") or {}
        return said, page.get("totalElements"), page.get("content") or [], crud.get("groups") or []

    return send


@pytest.mark.parametrize("route", ["/af-crud", "/af-paged", "/af-listing", "/af-view", "/af-edit"])
def test_it_leaves_out_what_is_about_a_field_the_caller_may_not_see(ask, route):
    Trail.rows = entries()
    said, total, rows, groups = ask("staff", route)
    assert "HUSH" not in said
    assert [r.get("field") for r in rows] == SHOWN
    assert total == len(SHOWN)
    assert [g["count"] for g in groups] == [len(SHOWN)]
    said, total, rows, _ = ask("boss", route)
    assert "new-HUSH0" in said
    assert len(rows) == total == len(HIDDEN) + len(SHOWN)


@pytest.mark.parametrize("route", ["/p", "/af-file"])
def test_and_the_layout_file_says_so(ask, route):
    Trail.rows = [about("own", "HUSH"), about("open", "SEEN")]
    said = ask("staff", route)[0]
    assert "new-SEEN" in said
    assert "HUSH" not in said
    assert "new-HUSH" in ask("boss", route)[0]


@pytest.mark.parametrize("language", ["en", "es", "fr", None])
def test_whatever_the_language_of_the_label_and_of_the_reader(ask, language):
    labels = ["Yearly wage", "Sueldo anual", "${i18n.pay}", "i18n.pay", "Bonus", "Prima"]
    Trail.rows = [about(f, f"HUSH{i}") for i, f in enumerate(labels)] + [about("open", "SEEN")]
    said = ask("staff", "/af-paid", language=language)[0]
    assert "new-SEEN" in said
    assert "HUSH" not in said
    assert ask("boss", "/af-paid", language=language)[1] == len(labels) + 1


def test_a_version_with_nothing_for_them_is_no_group(ask):
    Trail.rows = [about("own", "HUSH", datetime(2026, 6, 6)), about("open", "SEEN")]
    assert len(ask("staff", "/af-paged")[3]) == 1
    assert len(ask("boss", "/af-paged")[3]) == 2


def test_a_trail_the_application_pages(ask):
    """Every page and the total are of what they may see."""
    Trail.rows = [about("own", f"HUSH{i}") if i % 2 else about("open", f"SEEN{i}") for i in range(1300)]
    _, total, rows, _ = ask("staff", "/af-paged", page=2, size=10)
    assert total == 650
    assert [r["newValue"] for r in rows] == [f"new-SEEN{40 + i * 2}" for i in range(10)]
    Trail.asked = []
    assert ask("boss", "/af-paged", page=2, size=10)[1] == 1300
    assert [(p.page, p.size) for p in Trail.asked] == [(2, 10)]


@pytest.mark.parametrize("state", [
    {"searchText": "new-HUSH0"}, {"value": "new-HUSH0"}, {"field": "own"},
    {"searchText": "new-HUSH0", "size": 1, "page": 7},
    {"searchText": "new-HUSH0", "sort": [{"fieldId": "newValue", "direction": "descending"}]},
], ids=str)
def test_asking_for_it_says_no_more_than_asking_for_nothing(ask, state):
    Trail.rows = entries()
    _, total, rows, groups = ask("staff", "/af-paged", **state)
    assert (total, rows, groups) == (0, [], [])
    assert ask("boss", "/af-paged", **state)[1] == 1


def test_the_dialog_itself_brings_none(ask):
    Trail.rows = entries()
    assert "HUSH" not in ask("staff", "/af-crud", action_id="history")[0]


def test_what_the_layout_hides_inside_an_object(ask, tmp_path):
    page = tmp_path / "page.yaml"
    page.write_text(page.read_text().replace("id: own", "id: place-street"))
    Trail.rows = [about("place.street", "HUSH"), about("place.city", "SEEN")]
    said = ask("staff", "/p")[0]
    assert "new-SEEN" in said
    assert "HUSH" not in said
    assert "new-HUSH" in ask("boss", "/p")[0]


def alternating(many):
    return [about("own", f"HUSH{i}") if i % 2 else about("open", f"SEEN{i}") for i in range(many)]


@pytest.mark.parametrize("manner", [
    "ignores the page", "ignores the page, wrong total", "answers fewer than asked", "caps the page",
    "says too few", "says too many",
])
def test_of_a_trail_paged_badly_each_entry_once(ask, monkeypatch, manner):
    monkeypatch.setattr(Trail, "manner", manner)
    for many in (20, 900):
        Trail.rows, Trail.asked = alternating(many), []
        _, total, rows, _ = ask("staff", "/af-paged", size=5000)
        assert [r["newValue"] for r in rows] == [f"new-SEEN{i}" for i in range(0, many, 2)]
        assert total == many // 2
        assert len(Trail.asked) < 200
    assert "new-HUSH1" in ask("boss", "/af-paged", size=5000)[0]


def test_it_is_read_up_to_a_limit_and_the_log_says_so(ask, caplog):
    Trail.rows = alternating(10_400)
    assert ask("staff", "/af-paged", size=10)[1] == 5000
    assert caplog.text.count("read up to its entry 10000") == 1
    caplog.clear()
    assert ask("boss", "/af-paged", size=10)[1] == 10_400
    assert "read up to" not in caplog.text


def test_every_call_asks_what_the_caller_asked(ask):
    Trail.rows, Trail.searches = [about("open", f"SEEN{i}") for i in range(1300)], []
    ask("staff", "/af-paged", searchText="SEEN", action="update", sort=[{"fieldId": "who", "direction": "descending"}])
    assert len(Trail.searches) == 3
    assert len({str(s) for s in Trail.searches}) == 1
    text, action, sort = Trail.searches[0]
    assert (text, action, len(sort)) == ("SEEN", "update", 1)
