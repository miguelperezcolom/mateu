"""What an app gets wrong is answered with what was expected, not with an error of Python's; and a component's
action id may be written as the method's own name."""

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.dtos.records import Option  # noqa: E402
from mateu_ui.uidl import ActionRequest, ComponentTreeSupplier, HeaderBadge, HeaderBadgesSupplier, Message, PageResult, action, button, title, ui  # noqa: E402
from mateu_ui.uidl import components as fluent  # noqa: E402
from mateu_ui.uidl import more_components as mc  # noqa: E402


@ui("wrong-badge")
class WrongBadge(HeaderBadgesSupplier):
    def header_badges(self):
        return [HeaderBadge()]


@ui("option-field")
class OptionField(ComponentTreeSupplier):
    def component(self):
        return fluent.FormField(field_id="size", options=(Option(value="s", label="Small"), ("l", "Large")))


@ui("dict-page")
class DictPage(ComponentTreeSupplier):
    def component(self):
        return mc.Grid(content=(mc.GridColumn(id="name"),), page={"content": [{"name": "a"}], "totalElements": 1})


@ui("rows-page")
class RowsPage(ComponentTreeSupplier):
    def component(self):
        return mc.Grid(content=(mc.GridColumn(id="name"),), page=[{"name": "a"}])


@ui("own-name")
@title("Own name")
class OwnName(ComponentTreeSupplier):
    picked: str = ""

    def component(self):
        return fluent.VerticalLayout(content=(
            fluent.Code(code="x", line_action_id="pick_line"),
            fluent.Button(label="Save", action_id="save_all"),
            fluent.Button(label="No", action_id="no_such_one"),
        ))

    def pick_line(self):
        return Message("picked")

    @button()
    def save_all(self):
        return Message("saved")

    def _hidden_one(self):
        return Message("never")


MODULE = sys.modules[__name__]


def run(route, action_id=""):
    handler = SyncHandler(MateuRegistry(MODULE))
    answer = handler.handle(RunActionRq(route=route, consumed_route=route, action_id=action_id))
    return json.dumps(answer.model_dump(by_alias=True, mode="json"))


def test_a_field_marker_returned_as_a_header_badge_says_what_is_expected():
    with pytest.raises(TypeError, match=r"WrongBadge.header_badges\(\) must return Badge.*HeaderBadge"):
        run("wrong-badge")


def test_an_option_is_an_option_of_a_fluent_field():
    wire = run("option-field")
    assert '"label": "Small"' in wire and '"label": "Large"' in wire


def test_a_dict_is_a_page_of_a_grid():
    assert '"totalElements": 1' in run("dict-page")


def test_anything_else_as_a_page_says_what_is_expected():
    with pytest.raises(TypeError, match=r"Grid\(page=.*PageResult.*list"):
        run("rows-page")


def test_the_methods_own_name_reaches_the_wire_as_the_action_id():
    wire = run("own-name")
    assert '"lineActionId": "pickLine"' in wire and '"actionId": "saveAll"' in wire
    assert '"id": "pickLine"' in wire
    # what no method is named stays as it was written
    assert '"actionId": "no_such_one"' in wire


@pytest.mark.parametrize("action_id, said", [("pickLine", "picked"), ("saveAll", "saved")])
def test_the_action_runs(action_id, said):
    assert said in run("own-name", action_id)


@pytest.mark.parametrize("action_id", ["_hidden_one", "hiddenOne", "HiddenOne"])
def test_a_private_method_stays_out_of_reach(action_id):
    with pytest.raises(Exception):
        run("own-name", action_id)


@ui("grid-rows")
class GridRows(ComponentTreeSupplier):
    def component(self):
        return mc.Grid(
            id="files", tree=True, expanded=True,
            content=(mc.GridColumn(id="name", label="Name", action_id="open"),),
            page=PageResult(content=[{"name": "a.py"}], total_elements=1),
        )

    @action
    def open(self, request: ActionRequest):
        return Message(f"opened {request.parameters['name']}")


def test_a_row_click_runs_the_columns_action_with_the_row_as_parameters():
    drawn = run("grid-rows")
    assert '"actionId": "open"' in drawn and '"expanded": true' in drawn
    handler = SyncHandler(MateuRegistry(MODULE))
    answer = handler.handle(RunActionRq(route="grid-rows", consumed_route="grid-rows", action_id="open", parameters={"name": "a.py"}))
    assert "opened a.py" in json.dumps(answer.model_dump(by_alias=True, mode="json"))
