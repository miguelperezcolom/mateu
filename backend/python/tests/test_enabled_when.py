"""The Python half of ``conformance/client/enabled-when.json``: over an empty, a missing or a wrong value the server
says of a condition what the renderers' own evaluator says."""

from __future__ import annotations

import json
import logging
from pathlib import Path

import pytest

from mateu_ui.core import proxy_expression
from mateu_ui.uidl.messages import UserFacingException

from .test_editable_now import Trimmed, _send, handler  # noqa: F401

SPEC = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance/client/enabled-when.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("case", SPEC["cases"], ids=lambda c: c["enabledWhen"])
def test_the_server_says_what_the_renderer_does(case):
    said = {}
    for name in case["enabled"]:
        state = {"limit": 2, **({} if name == "missing" else {case["field"]: SPEC["values"][case["field"]][name]})}
        roots = {"state": state, "appState": {}, "selection": [], "selectionCount": 0}
        try:
            said[name] = proxy_expression.truthy(proxy_expression.evaluate(case["enabledWhen"], state, None, None, roots))
        except proxy_expression.Unsupported:
            pytest.fail("outside the subset: the server would not check it")
        except Exception:  # noqa: BLE001
            said[name] = "error"
    assert said == case["enabled"]


def test_a_condition_that_cannot_be_evaluated_says_where_it_is(handler, caplog):  # noqa: F811
    with caplog.at_level(logging.WARNING), pytest.raises(UserFacingException):
        _send(handler, Trimmed, "/now/trimmed", "pay", {"note": None})
    said = caplog.text
    assert "'pay'" in said and "Trimmed" in said and "state.note.trim() != 'x'" in said
