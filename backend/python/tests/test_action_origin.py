"""An action tells where it came from — the Python mirror of Java's ``ActionOriginSyncTest``: the
origin the client sent rides ``request.origin``; an older client sends none."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import Message, action, ui  # noqa: E402


@ui("/origin")
class OriginForm:
    name: str = "x"

    @action
    def echo(self, request: RunActionRq) -> Message:
        o = request.origin
        if o is None:
            return Message("unknown|None|None")
        return Message(f"{o.trigger}|{o.control_id}|{o.field_id}")


MODULE = sys.modules[__name__]


def echo(origin):
    inc = SyncHandler(MateuRegistry(MODULE)).handle(
        RunActionRq.model_validate(
            {
                "route": "/origin",
                "actionId": "echo",
                "serverSideType": type_name(OriginForm),
                "componentState": {"name": "x"},
                **({"origin": origin} if origin is not None else {}),
            }
        )
    )
    return inc.messages[0].text


def test_the_action_reads_the_origin_the_client_sent():
    assert echo({"kind": "shortcut", "controlId": "save-button"}) == "shortcut|save-button|None"
    assert echo({"kind": "click", "controlId": "translate", "fieldId": "description"}) == (
        "click|translate|description"
    )


def test_no_origin_is_none():
    assert echo(None) == "unknown|None|None"


def test_a_kind_nobody_knows_is_unknown():
    assert echo({"kind": "telepathy"}) == "unknown|None|None"
