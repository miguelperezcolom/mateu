"""An edit made offline is the edit an online save makes: over the stored record, which keeps what the
caller can't see or change, inside its objects and rows too; its key is never one of the changes."""

import copy
import sys
from pathlib import Path
from typing import Annotated, Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest  # noqa: E402

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, offline, type_name  # noqa: E402
from mateu_ui.core.offline import CrudSyncSource  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    Crud,
    EyesOnly,
    Hidden,
    Identity,
    Lookup,
    PushOutcome,
    ReadOnly,
    ReadOnlyUnless,
    SyncDirection,
    SyncPage,
    SyncSource,
    Version,
    app,
    menu_item,
    offline_dataset,
    title,
    ui,
)

BOSS = ("boss",)
K1, K2 = "0190a8a8-0000-7000-8000-000000000001", "0190a8a8-0000-7000-8000-000000000002"
NEW = "0190a8a8-0000-7000-8000-000000000009"


class Address:
    city: str | None = "c0"
    secret: Annotated[str | None, EyesOnly(roles=BOSS)] = "s0"
    lock: Annotated[str | None, ReadOnlyUnless(roles=BOSS)] = "l0"
    ro: Annotated[str | None, ReadOnly()] = "r0"


class Line:
    id: str | None = None
    what: str | None = ""
    secret: Annotated[str | None, EyesOnly(roles=BOSS)] = "s0"
    lock: Annotated[str | None, ReadOnlyUnless(roles=BOSS)] = "l0"
    price: Annotated[str | None, ReadOnly()] = "p0"


class Stop:
    place: str | None = None
    secret: Annotated[str | None, EyesOnly(roles=BOSS)] = "s0"


class Customer:
    id: str | None = None
    name: str | None = None


class Order:
    id: str | None = None
    title: str | None = "t"
    note: Annotated[str | None, EyesOnly(roles=BOSS)] = "n0"
    lock: Annotated[str | None, ReadOnlyUnless(roles=BOSS)] = "k0"
    ro: Annotated[str | None, ReadOnly()] = "r0"
    hid: Annotated[str | None, Hidden()] = "h0"
    addr: Address | None = None
    lines: list[Line] | None = None
    stops: list[Stop] | None = None
    customer_id: Annotated[str | None, Lookup()] = None
    customer: Annotated[Customer | None, Lookup()] = None
    version: Annotated[int, Version()] = 0


def of(cls, **values):
    made = cls()
    for name, value in values.items():
        setattr(made, name, value)
    return made


def line(n: str) -> Line:
    return of(Line, id=f"L{n}", what=f"w{n}", secret=f"S{n}", lock=f"K{n}", price=f"P{n}")


DB: dict[str, Any] = {}
SEEN: list = []


def reset() -> None:
    DB.clear()
    SEEN.clear()
    for n, key in ((1, K1), (2, K2)):
        DB[key] = of(
            Order, id=key, title=f"T{n}", note=f"NOTE{n}", lock=f"LOCK{n}", ro=f"RO{n}", hid=f"HID{n}",
            addr=of(Address, city=f"C{n}", secret=f"AS{n}", lock=f"AL{n}", ro=f"AR{n}"),
            lines=[line(f"{n}1"), line(f"{n}2")], customer_id="c1", customer=of(Customer, id="c1", name="Acme"), version=3,
        )


@ui("orders")
@title("Orders")
class Orders(Crud[Order]):
    def options(self, field):
        from mateu_ui.dtos import Option

        return [Option(value=of(Customer, id=i, name=n), label=n) for i, n in (("c1", "Acme"), ("c2", "Globex"))]

    def fetch(self, search):
        return copy.deepcopy(list(DB.values()))

    def get(self, id_):
        return copy.deepcopy(DB.get(id_))

    def save(self, entity):
        DB[entity.id] = copy.deepcopy(entity)

    def delete(self, id_):
        DB.pop(id_, None)


@offline_dataset(name="orders", direction=SyncDirection.BOTH)
class OrdersSync(CrudSyncSource):
    def __init__(self):
        super().__init__(Orders)


@offline_dataset(name="own", direction=SyncDirection.BOTH)
class OwnSync(SyncSource):
    """A source the application writes: it does with a change what it wants."""

    record_type = Order

    def pull(self, cursor, limit):
        return SyncPage.full([], "c")

    def push(self, change):
        SEEN.append(change)
        return PushOutcome.accepted(None, change.record)


@offline_dataset(name="touched", direction=SyncDirection.BOTH)
class TouchedSync(CrudSyncSource):
    """One of the framework's that the application completes."""

    def __init__(self):
        super().__init__(Orders)

    def push(self, change):
        change.changed_fields["title"] = "BY THE APP"
        return super().push(change)


@ui("")
@app("Orders")
class Shell:
    @menu_item
    def orders(self) -> Orders:
        return Orders()


SOURCES = (Shell, Orders, OrdersSync, OwnSync, TouchedSync)


def handler(role: str = "staff") -> SyncHandler:
    offline.reset()
    return SyncHandler(MateuRegistry(*SOURCES), identity_provider=lambda: Identity(name=role, roles=(role,)))


def run(h, action, **parameters):
    increment = h.handle(
        RunActionRq.model_validate({
            "route": "", "consumedRoute": "", "serverSideType": type_name(Shell), "actionId": action,
            "initiatorComponentId": "app", "parameters": parameters,
        }),
        "",
    )
    return next(iter(increment.fragments[0].data.values()))


def push(changed, role="staff", key=K1, op="update", dataset="orders", base=3, record=None):
    change = {"op": op, "key": key, "changedFields": changed, "baseVersion": base,
              "record": {"title": "T1"} if record is None else record}
    return run(handler(role), offline.PUSH, dataset=dataset, change=change)


def said(row) -> tuple:
    return (row.id, row.what, row.secret, row.lock, row.price)


def address(a) -> tuple:
    return (a.city, a.secret, a.lock, a.ro)


@pytest.fixture(autouse=True)
def _data(monkeypatch, tmp_path):
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path / "none"))
    reset()


# --------------------------------------------------------------------------------- the record's key


@pytest.mark.parametrize("dataset", ["orders", "touched"])
def test_the_key_of_a_record_is_not_one_of_its_changes(dataset):
    other = vars(DB[K2]).copy()
    assert push({"id": K2, "title": "OKT"}, dataset=dataset)["result"] == "accepted"
    assert DB[K1].id == K1 and DB[K1].title in ("OKT", "BY THE APP")
    assert (DB[K2].title, DB[K2].note) == (other["title"], other["note"]) and len(DB) == 2


def test_a_key_of_another_name_isnt_either_and_neither_is_the_id():
    class Coded:
        code: str | None = None
        id: str | None = None
        name: str | None = None

    rows = {"a": of(Coded, code="a", id="1", name="A"), "b": of(Coded, code="b", id="2", name="B")}
    saved = []

    class CodedCrud(Crud[Coded]):
        def fetch(self, search):
            return list(rows.values())

        def get(self, id_):
            return copy.deepcopy(rows.get(id_))

        def save(self, entity):
            saved.append((entity.code, entity.id, entity.name))

    @offline_dataset(name="coded", direction=SyncDirection.BOTH, key="code")
    class CodedSync(CrudSyncSource):
        def __init__(self):
            super().__init__(CodedCrud)

    offline.reset()
    h = SyncHandler(MateuRegistry(*SOURCES, CodedCrud, CodedSync), identity_provider=lambda: Identity(name="s", roles=()))
    change = {"op": "update", "key": "a", "record": {"name": "N"}, "changedFields": {"code": "b", "id": "2", "name": "N"}}
    assert run(h, offline.PUSH, dataset="coded", change=change)["result"] == "accepted"
    assert saved == [("a", "1", "N")]


def test_a_record_kept_as_a_map_keeps_its_key_and_takes_the_changes():
    rows = {"a": {"id": "a", "name": "A", "more": 1}, "b": {"id": "b", "name": "B", "more": 2}}

    class MapCrud(Crud[dict]):
        def fetch(self, search):
            return list(rows.values())

        def get(self, id_):
            return copy.deepcopy(rows.get(id_))

        def save(self, entity):
            rows[entity["id"]] = entity

    @offline_dataset(name="maps", direction=SyncDirection.BOTH, key="id")
    class MapSync(CrudSyncSource):
        def __init__(self):
            super().__init__(MapCrud, dict)

    offline.reset()
    h = SyncHandler(MateuRegistry(*SOURCES, MapCrud, MapSync), identity_provider=lambda: Identity(name="s", roles=()))
    change = {"op": "update", "key": "a", "record": {"name": "N"}, "changedFields": {"id": "b", "name": "N"}}
    assert run(h, offline.PUSH, dataset="maps", change=change)["result"] == "accepted"
    assert rows == {"a": {"id": "a", "name": "N", "more": 1}, "b": {"id": "b", "name": "B", "more": 2}}


# --------------------------------------------------------------------------------- objects and rows


def test_an_edit_of_a_list_or_an_object_keeps_what_the_caller_doesnt_see():
    push({"lines": [{"id": "L11", "what": "changed"}, {"id": "L12", "what": "w12"}], "addr": {"city": "X"}})
    assert [said(row) for row in DB[K1].lines] == [("L11", "changed", "S11", "K11", "P11"), ("L12", "w12", "S12", "K12", "P12")]
    assert address(DB[K1].addr) == ("X", "AS1", "AL1", "AR1")


def test_what_the_caller_may_not_write_inside_isnt_written():
    forged = {"secret": "F", "lock": "F"}
    push({"addr": {"city": "X", "ro": "F", **forged}, "hid": "F", "ro": "F", "note": "F", "lock": "F",
          "lines": [{"id": "L11", "what": "x", "price": "F", **forged}, {"id": "L12", "what": "w12"}]})
    o = DB[K1]
    assert address(o.addr) == ("X", "AS1", "AL1", "AR1")
    assert said(o.lines[0]) == ("L11", "x", "S11", "K11", "P11")
    assert (o.note, o.lock, o.ro, o.hid) == ("NOTE1", "LOCK1", "RO1", "HID1")


def test_the_names_a_device_sends_for_the_fields_of_an_object():
    push({"title": "D", "addr-city": "DC", "addr-secret": "F", "addr-lock": "F", "addr-ro": "F"})
    assert DB[K1].title == "D" and address(DB[K1].addr) == ("DC", "AS1", "AL1", "AR1")


def test_a_record_created_offline_with_those_names():
    out = push(None, op="create", key=NEW, base=None,
               record={"title": "N", "addr-city": "NC", "addr-secret": "F", "addr-lock": "F", "addr-ro": "F",
                       "lines": [{"id": "L1", "what": "n", "secret": "F", "price": "F"}]})
    assert out["result"] == "accepted" and DB[NEW].id == NEW
    assert address(DB[NEW].addr) == ("NC", "s0", "l0", "r0")
    assert said(DB[NEW].lines[0]) == ("L1", "n", "s0", "l0", "p0")


def test_rows_removed_moved_and_added_keep_each_its_own():
    push({"lines": [{"id": "L12", "what": "w12"}, {"id": "L99", "what": "new"}, {"id": "L11", "what": "w11"}]})
    assert [said(row) for row in DB[K1].lines] == [
        ("L12", "w12", "S12", "K12", "P12"), ("L99", "new", "s0", "l0", "p0"), ("L11", "w11", "S11", "K11", "P11")]
    push({"lines": [{"id": "L11", "what": "w11"}]}, base=4)
    assert [said(row) for row in DB[K1].lines] == [("L11", "w11", "S11", "K11", "P11")]


def test_who_may_writes_and_clears_them():
    push({"note": "B", "lock": "", "addr": {"city": "C1", "secret": None, "lock": "B"},
          "lines": [{"id": "L11", "what": "w11", "secret": "B", "lock": ""}]}, role="boss")
    o = DB[K1]
    assert (o.note, o.lock) == ("B", "") and address(o.addr) == ("C1", None, "B", "AR1")
    assert said(o.lines[0]) == ("L11", "w11", "B", "", "P11")


def test_rows_that_cant_be_told_apart_are_refused_with_the_text_of_a_save():
    DB[K1].stops = [of(Stop, place="A", secret="SA"), of(Stop, place="B", secret="SB")]
    stops = {"title": "X", "stops": [{"place": "C"}]}
    out = push(stops)
    assert out["result"] == "rejected" and "told apart" in out["message"]
    assert push(stops, base=2)["result"] == "conflict"
    assert [(s.place, s.secret) for s in DB[K1].stops] == [("A", "SA"), ("B", "SB")] and DB[K1].title == "T1"


# --------------------------------------------------------------------------------- references


def test_another_customer_is_an_edit_of_the_reference():
    push({"customerId": "c2", "customer": {"id": "c2", "name": "Globex"}})
    assert DB[K1].customer_id == "c2" and DB[K1].customer.id == "c2"


def test_a_reference_is_removed():
    push({"customerId": None, "customer": None})
    assert DB[K1].customer_id is None and DB[K1].customer is None
    assert DB[K1].title == "T1" and DB[K1].addr.secret == "AS1"


def test_a_new_record_doesnt_take_the_id_of_another():
    out = push(None, op="create", key=NEW, base=None, record={"title": "N", "id": K2})
    assert out["result"] == "accepted" and DB[NEW].title == "N" and DB[K2].title == "T2"


# --------------------------------------------------------------------------------- the application's own source


def test_a_source_of_the_application_gets_only_what_the_caller_may_write():
    push({"id": K2, "title": "X", "addr": {"city": "X", "secret": "F", "lock": "F", "ro": "F"},
          "lines": [{"id": "L11", "what": "x", "secret": "F", "lock": "F", "price": "F"}]}, dataset="own")
    assert SEEN[0].changed_fields == {"title": "X", "addr": {"city": "X"}, "lines": [{"id": "L11", "what": "x"}]}
    push({"addr-city": "Y", "addr-secret": "F"}, dataset="own")
    assert SEEN[1].changed_fields == {"addr": {"city": "Y"}}
    push({"note": "B", "addr": {"secret": "B"}}, dataset="own", role="boss")
    assert SEEN[2].changed_fields == {"note": "B", "addr": {"secret": "B"}}


def test_what_the_application_does_with_the_changes_counts():
    push({"title": "X", "lines": [{"id": "L11", "what": "x"}]}, dataset="touched")
    assert DB[K1].title == "BY THE APP" and [said(r) for r in DB[K1].lines] == [("L11", "x", "S11", "K11", "P11")]


# --------------------------------------------------------------------------------- the cursor, and changes meanwhile


def pull(role="staff", cursor=None):
    return run(handler(role), offline.PULL, dataset="orders", cursor=cursor)


def test_the_cursor_says_only_what_the_caller_may_read():
    first = pull()["nextCursor"]
    DB[K1].note, DB[K1].addr.secret, DB[K1].lines[0].secret = "other", "other", "other"
    again = pull(cursor=first)
    assert again["nextCursor"] == first and again["upserts"] == []
    DB[K1].addr.city = "moved"
    moved = pull(cursor=first)
    assert moved["nextCursor"] != first and len(moved["upserts"]) == 2


def test_who_gets_a_role_or_loses_it_downloads_again():
    staff = pull()["nextCursor"]
    boss = pull("boss", staff)
    assert boss["resetRequired"] and boss["upserts"][0]["note"] == "NOTE1"
    back = pull("staff", boss["nextCursor"])
    assert back["resetRequired"] and "note" not in back["upserts"][0]


def test_what_somebody_else_changed_meanwhile_where_the_caller_cant_see_stays():
    DB[K1].note, DB[K1].addr.secret, DB[K1].lines[0].secret = "MEANWHILE", "MEANWHILE", "MEANWHILE"
    out = push({"title": "X", "addr-city": "X", "lines": [{"id": "L11", "what": "X"}, {"id": "L12", "what": "w12"}]})
    o = DB[K1]
    assert out["result"] == "accepted" and "MEANWHILE" not in str(out)
    assert (o.note, o.addr.secret, o.lines[0].secret) == ("MEANWHILE",) * 3 and (o.title, o.addr.city, o.lines[0].what) == ("X",) * 3
    # a save raises the version, whatever it changed: that one is still a conflict
    assert push({"title": "Y"}, base=3)["result"] == "conflict" and DB[K1].title == "X"
