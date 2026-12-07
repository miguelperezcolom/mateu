"""``@split_crud`` and ``@foldout_detail`` — the Python mirror of Java's ``@SplitCrud`` and
``FoldoutDetailSyncTest`` / ``FoldoutPanelWidthTest`` (and the .NET SplitCrudAndFoldoutDetailTests).

``@split_crud`` is a port idiom: Java splits its crud MEDIATOR's content area (list left, form
right); the ports have no mediator, so the form opens in a MODELESS drawer beside the listing — both
visible at once, the creation form without Cancel, the listing refreshed after a save."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Annotated

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    AutoEditableView,
    Crud,
    PanelWidth,
    Section,
    foldout_detail,
    split_crud,
    title,
    ui,
)


class Item:
    id: str = ""
    name: str = ""

    def __init__(self, id: str = "", name: str = ""):
        self.id = id
        self.name = name


ITEMS: list[Item] = []


@ui("split-items")
@title("Items")
@split_crud
class SplitItems(Crud[Item]):
    element_type = Item

    def fetch(self, search):
        return ITEMS

    def save(self, entity):
        if not entity.id:
            entity.id = str(len(ITEMS) + 1)
        ITEMS[:] = [i for i in ITEMS if i.id != entity.id]
        ITEMS.append(entity)


@foldout_detail(overview=["Reserva", "Importes"], folded=["Seguimiento"])
class BookingView:
    locator: Annotated[str, Section("Reserva")] = "QN29HB"
    hotel: str = "MRU01"
    partner: str = ""
    holder: Annotated[str, Section("Titular")] = "Giulia Keller"
    phone: str | None = None
    payments: Annotated[list[str], Section("Pagos")] = []
    total: Annotated[str, Section("Importes")] = "306.00 EUR"
    cancellation: Annotated[str, Section("Cancelación")] = " "
    version: Annotated[str, Section("Seguimiento")] = "2"


@ui("foldout/view")
class BookingPage(AutoEditableView[BookingView]):
    def load(self) -> BookingView:
        return BookingView()

    def persist(self, entity: BookingView) -> None:
        pass


@ui("foldout/edit")
@foldout_detail()
class BookingEditor:
    locator: Annotated[str, Section("Reserva")] = "QN29HB"
    holder: Annotated[str, Section("Titular")] = "Giulia Keller"


MODULE = sys.modules[__name__]


def handler() -> SyncHandler:
    return SyncHandler(MateuRegistry(MODULE))


def _walk(node):
    yield node
    if isinstance(node, dict):
        for v in node.values():
            yield from _walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from _walk(v)


def _view():
    return handler().handle(RunActionRq(
        route="/foldout/view/view", consumedRoute="/foldout/view", actionId="",
        serverSideType=f"{__name__}.BookingPage",
    ))


# ── @split_crud ───────────────────────────────────────────────────────────────

def _reset():
    ITEMS[:] = [Item("1", "Ada"), Item("2", "Grace")]


def _drawer(inc):
    return inc.fragments[0].component.metadata


def test_split_crud_opens_the_form_in_a_modeless_drawer_beside_the_listing():
    _reset()
    inc = handler().handle(RunActionRq(
        route="/split-items", actionId="new",
        serverSideType=f"{__name__}.SplitItems", initiatorComponentId="ux_list"))
    assert inc.fragments[0].action == "Add"
    assert _drawer(inc).modeless is True


def test_split_crud_creation_form_has_no_cancel():
    _reset()
    inc = handler().handle(RunActionRq(
        route="/split-items", actionId="new",
        serverSideType=f"{__name__}.SplitItems", initiatorComponentId="ux_list"))
    ids = [b.action_id for b in _drawer(inc).content.children[0].metadata.toolbar]
    assert "cancel-new" not in ids
    assert "create" in ids


def test_split_crud_edit_keeps_cancel_and_the_view_page_has_no_back_to_list():
    _reset()
    edit = handler().handle(RunActionRq(
        route="/split-items", actionId="view", parameters={"id": "1"},
        serverSideType=f"{__name__}.SplitItems", initiatorComponentId="ux_list"))
    assert "cancel-edit" in [b.action_id for b in _drawer(edit).content.children[0].metadata.toolbar]
    view = handler().handle(RunActionRq(route="/split-items/1", actionId=""))
    assert "cancel-view" not in view.model_dump_json(by_alias=True)


def test_split_crud_save_refreshes_the_listing():
    _reset()
    inc = handler().handle(RunActionRq(
        route="/split-items/new", actionId="create", componentState={"name": "Katherine"},
        serverSideType=f"{__name__}.SplitItems", initiatorComponentId="ux_list"))
    assert [i.name for i in ITEMS][-1] == "Katherine"
    assert "RunAction" in [c.type for c in inc.commands]


# ── @foldout_detail ───────────────────────────────────────────────────────────

def _foldout(inc):
    dumped = inc.model_dump(by_alias=True, mode="json")
    return next((n for n in _walk(dumped) if isinstance(n, dict) and n.get("type") == "FoldoutLayout"), None)


def test_the_read_only_view_is_an_overview_plus_one_panel_per_section_with_content():
    foldout = _foldout(_view())
    assert foldout is not None
    # Pagos (empty list) and Cancelación (blank) have nothing to show: no panel for them
    assert [p["title"] for p in foldout["panels"]] == ["Titular", "Seguimiento"]
    assert [p["open"] for p in foldout["panels"]] == [True, False]
    assert foldout["orientation"] == "vertical"


def test_empty_fields_are_left_out_and_the_overview_carries_its_sections():
    dumped = _view().model_dump(by_alias=True, mode="json")
    ids = [n["fieldId"] for n in _walk(dumped) if isinstance(n, dict) and n.get("type") == "FormField"]
    assert {"locator", "hotel", "total", "holder", "version"} <= set(ids)
    assert not {"partner", "phone", "payments", "cancellation"} & set(ids)


def test_an_editable_form_is_not_a_foldout():
    inc = handler().handle(RunActionRq(route="/foldout/edit", actionId=""))
    assert _foldout(inc) is None


def test_panel_widths_follow_the_section_or_the_content():
    from mateu_ui.core.mapper.layout import _panel_width
    from mateu_ui.core.reflection import FieldInfo

    short = [FieldInfo("a", str), FieldInfo("b", str)]
    longer = [FieldInfo(n, str) for n in "abcde"]
    listy = [FieldInfo("rows", list[str])]
    assert _panel_width(None, short) == "20rem"
    assert _panel_width(None, longer) == "28rem"
    assert _panel_width(None, listy) == "44rem"
    assert _panel_width(Section("x", panel_width=PanelWidth.MEDIUM), short) == "28rem"
    assert _panel_width(Section("x", panel_width=PanelWidth.WIDE), short) == "44rem"
    assert _panel_width(Section("x", panel_width=PanelWidth.NARROW), listy) == "20rem"
