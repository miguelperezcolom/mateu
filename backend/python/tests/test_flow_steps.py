"""Flows that wait (Mateu 3.5; mirrors Java's ActionDtoMapperFlowTest): a flow without ``when``,
``onSuccess`` or ``onError`` travels as plain commands, as before; one with any of them travels as
ONE ``Flow`` command carrying the authored steps."""

import pytest
import yaml

from mateu_ui.core import version_skew
from mateu_ui.core.action_registry import _step, lower
from mateu_ui.uidl.flow import (
    CloseOverlay,
    Emit,
    MarkClean,
    Navigate,
    RunAction,
    flow_commands,
    returned_step,
)


def read(text: str):
    return [s for s in (_step(n) for n in yaml.safe_load(text)) if s is not None]


def test_a_flow_that_does_not_wait_stays_plain_commands():
    commands = flow_commands([MarkClean(), Navigate("orders"), RunAction("refresh")], lower)
    assert [c.type for c in commands] == ["MarkAsClean", "NavigateTo", "RunAction"]


def test_a_run_action_with_branches_makes_the_whole_flow_one_flow_command():
    commands = flow_commands(
        [
            RunAction(
                "save",
                on_success=(MarkClean(), Navigate("orders/${state.id}/lines", when="state.pendingLines > 0")),
                on_error=(),
            ),
            Emit("after"),
        ],
        lower,
    )
    assert len(commands) == 1
    assert commands[0].type == "Flow"
    assert commands[0].target_component_id is None
    assert commands[0].data == {
        "v": 1,
        "steps": [
            {
                "type": "RunAction",
                "actionId": "save",
                "onSuccess": [
                    {"type": "MarkClean"},
                    {"type": "Navigate", "route": "orders/${state.id}/lines", "when": "state.pendingLines > 0"},
                ],
                "onError": [],
            },
            {"type": "Emit", "event": "after"},
        ],
    }


def test_the_yaml_reads_when_on_success_and_on_error():
    steps = read(
        """
- type: RunAction
  actionId: save
  onSuccess:
    - type: MarkClean
    - type: Navigate
      route: orders
      when: "!((state.pendingLines ?? 0) > 0)"
  onError:
    - type: Emit
      event: saveFailed
- type: CloseOverlay
  when: state.inDialog === true
"""
    )
    assert steps == [
        RunAction(
            "save",
            on_success=(MarkClean(), Navigate("orders", when="!((state.pendingLines ?? 0) > 0)")),
            on_error=(Emit("saveFailed"),),
        ),
        CloseOverlay(when="state.inDialog === true"),
    ]
    assert flow_commands(steps, lower)[0].type == "Flow"


def test_a_flow_without_the_new_keys_reads_as_before():
    steps = read("- type: MarkClean\n- type: Navigate\n  route: home\n")
    assert steps == [MarkClean(), Navigate("home")]
    assert [c.type for c in flow_commands(steps, lower)] == ["MarkAsClean", "NavigateTo"]


def test_a_yaml_boolean_when_reads_as_its_text():
    assert read("- type: MarkClean\n  when: false\n") == [MarkClean(when="false")]


def test_a_branch_that_is_not_a_list_makes_the_browser_refuse_the_flow():
    steps = read("- type: RunAction\n  actionId: save\n  onSuccess:\n    type: MarkClean\n")
    data = flow_commands(steps, lower)[0].data
    assert data["steps"][0]["onSuccess"] == [{"type": "Unreadable"}]


def test_a_returned_step_that_waits_is_refused():
    plain = RunAction("x")
    assert returned_step(plain) is plain
    with pytest.raises(ValueError, match="declare the flow on an action"):
        returned_step(Navigate("orders", when="state.x > 0"))
    with pytest.raises(ValueError):
        returned_step(RunAction("save", on_error=()))


def test_a_renderer_without_the_flows_token_predates_flows():
    assert version_skew.predates_flows("vaadin/0.0.15 wire/3.0")
    assert not version_skew.predates_flows("vaadin/0.0.16 wire/3.0 flows/1")
    assert not version_skew.predates_flows(None)
    assert not version_skew.predates_flows("curl/8.0")
    skew = version_skew.VersionSkew([], configured="b1")
    warning = skew.flow_warning_for("vaadin/0.0.15 wire/3.0")
    assert warning is not None and "Mateu 3.5.0" in warning
    assert skew.flow_warning_for("vaadin/0.0.15 wire/3.0") is None  # once per renderer


def test_the_catalogue_closure_follows_run_actions_inside_branches(tmp_path):
    from mateu_ui.core.action_registry import ActionRegistry

    (tmp_path / "actions.yaml").write_text(
        "type: Actions\n"
        "actions:\n"
        "  - id: saveOrder\n"
        "    steps:\n"
        "      - type: RunAction\n"
        "        actionId: save\n"
        "        onSuccess:\n"
        "          - type: RunAction\n"
        "            actionId: refreshList\n"
        "  - id: refreshList\n"
        "    steps:\n"
        "      - type: Emit\n"
        "        event: refresh\n"
    )
    found = ActionRegistry(directory=str(tmp_path)).referenced_by(["saveOrder"], owned=[])
    assert [a.id for a in found] == ["saveOrder", "refreshList"]
