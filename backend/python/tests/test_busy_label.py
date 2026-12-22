"""The busy button's server half (Java's ``@Action(busyLabel)``, .NET's ``BusyLabelTests``):
``@action_options(busy_label=…)`` travels as ``busyLabel`` — trimmed, translated like the button
labels, omitted when unset or blank — and a YAML definition's ``actions:`` entry takes
``busyLabel:``."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.core.mapper import set_current_translate  # noqa: E402
from mateu_ui.core.mapper._common import busy_label_of  # noqa: E402
from mateu_ui.core.rest_source_registry import RestSourceRegistry  # noqa: E402
from mateu_ui.core.route_registry import RouteRegistry  # noqa: E402
from mateu_ui.core.yaml_spec_loader import YamlSpecLoader, declared_actions_of  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    Crud,
    Message,
    Translator,
    action_options,
    button,
    list_toolbar_button,
    title,
    ui,
    view_toolbar_button,
)


@ui("busy-label")
@title("Busy label")
class BusyLabelPage:
    name: str = "Ada"

    @button()
    @action_options(busy_label="  Saving…  ")
    def save(self):
        return Message("Saved")

    @button()
    @action_options(busy_label="busy.sending")
    def send(self):
        return Message("Sent")

    @button()
    @action_options(busy_label="   ")
    def blank(self):
        return Message("Blank")

    @button()
    def plain(self):
        return Message("Plain")


class BusyBooking:
    id: str = ""
    guest: str = ""


@ui("busy-toolbar")
@title("Bookings")
class BusyBookings(Crud[BusyBooking]):
    def fetch(self, search=None):
        return []

    def get(self, id):
        booking = BusyBooking()
        booking.id = id
        return booking

    def save(self, entity):
        pass

    def delete(self, id):
        pass

    @list_toolbar_button
    @action_options(busy_label="Confirming…")
    def confirm(self, selection: list[BusyBooking]):
        pass

    @view_toolbar_button
    @action_options(busy_label="Sending…")
    def resend(self, booking: BusyBooking):
        pass


def test_a_cruds_own_toolbar_buttons_carry_theirs():
    handler = SyncHandler(MateuRegistry(BusyBookings))
    for route, id_, expected in (
        ("busy-toolbar", "action-on-row-confirm", "Confirming…"),
        ("busy-toolbar/B-1", "action-on-view-resend", "Sending…"),
    ):
        rq = RunActionRq.model_validate(
            {"route": route, "consumedRoute": "_empty", "actionId": "", "componentState": {}}
        )
        actions = {a.id: a for a in handler.handle(rq, "").fragments[0].component.actions}
        assert actions[id_].busy_label == expected


class Spanish(Translator):
    def translate(self, key: str) -> str:
        return {"busy.sending": "Enviando…", "Saving…": "Guardando…"}.get(key, key)


def _actions(translator=None) -> dict:
    handler = SyncHandler(MateuRegistry(BusyLabelPage), translator)
    rq = RunActionRq.model_validate(
        {"route": "busy-label", "consumedRoute": "_empty", "actionId": "", "componentState": {}}
    )
    increment = handler.handle(rq, "")
    return {a.id: a for a in increment.fragments[0].component.actions}


def test_the_busy_label_travels_trimmed_on_the_action_dto():
    actions = _actions()
    assert actions["save"].busy_label == "Saving…"
    assert actions["send"].busy_label == "busy.sending"
    assert actions["save"].model_dump(by_alias=True, exclude_none=True)["busyLabel"] == "Saving…"


def test_an_unset_or_blank_busy_label_is_omitted_from_the_wire():
    actions = _actions()
    assert actions["blank"].busy_label is None
    assert actions["plain"].busy_label is None
    assert "busyLabel" not in actions["plain"].model_dump(by_alias=True, exclude_none=True)


def test_the_busy_label_goes_through_the_app_translator():
    actions = _actions(Spanish())
    assert actions["save"].busy_label == "Guardando…"
    assert actions["send"].busy_label == "Enviando…"


def test_without_a_request_translator_the_label_is_kept_as_written():
    set_current_translate(None)
    assert busy_label_of(" Saving… ") == "Saving…"
    assert busy_label_of(None) is None
    assert busy_label_of("  ") is None


def test_a_yaml_declared_action_reads_its_busy_label():
    declared = {a.id: a.dto for a in declared_actions_of({"actions": [
        {"id": "save", "busyLabel": " Saving… "},
        {"id": "blank", "busyLabel": "  "},
        {"id": "plain"},
    ]})}
    assert declared["save"].busy_label == "Saving…"
    assert declared["blank"].busy_label is None
    assert declared["plain"].busy_label is None


def test_a_yaml_declared_busy_label_is_translated_per_request(tmp_path):
    specs = tmp_path / "specs" / "ui"
    specs.mkdir(parents=True)
    (specs / "person-new.yaml").write_text(
        "type: Form\n"
        "title: New person\n"
        "content:\n"
        "  - {type: Button, label: Save, actionId: save}\n"
        "actions:\n"
        "  - id: save\n"
        "    busyLabel: Saving…\n"
        "  - id: back\n",
        encoding="utf-8",
    )
    (specs / "routes.yaml").write_text(
        "routes:\n  - route: people/new\n    layout: person-new.yaml\n", encoding="utf-8"
    )
    handler = SyncHandler(MateuRegistry(), Spanish(), rest_sources=RestSourceRegistry(directory=str(specs)))
    handler.routes = RouteRegistry(str(specs))
    handler.yaml_specs = YamlSpecLoader(str(specs), handler.routes)
    increment = handler.handle(RunActionRq(route="/people/new", action_id=""))
    actions = {a.id: a for a in increment.fragments[0].component.actions}
    assert actions["save"].busy_label == "Guardando…"
    assert actions["back"].busy_label is None
