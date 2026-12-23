"""The role example of the sign-in guide for Python, run as the guide prints it: a caller without the role neither
opens the page nor runs its button, by its address or by its type."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

from mateu_ui.core import MateuForbiddenException, MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import Identity, Message, button, eyes_only, ui  # noqa: F401 - the names the example uses

GUIDE = (Path(__file__).resolve().parents[3] / "doc/src/content/docs/deploy/sign-in.mdx").read_text(encoding="utf-8")
_from = GUIDE.index("\n", GUIDE.index('title="admin_panel.py"')) + 1
exec(compile(GUIDE[_from:GUIDE.index("```", _from)], "sign-in.mdx", "exec"), globals())

ROUTE = {"route": "admin-panel"}
TYPE = {"server_side_type": type_name(globals()["AdminPanel"])}


def _handler(*roles: str) -> SyncHandler:
    return SyncHandler(MateuRegistry(sys.modules[__name__]), identity_provider=lambda: Identity(name="ann", roles=roles))


@pytest.mark.parametrize("where", [ROUTE, TYPE, ROUTE | TYPE])
@pytest.mark.parametrize("action", ["", "purge"])
def test_only_an_administrator_opens_the_page_or_runs_its_button(where, action):
    for roles in ((), ("clerk",)):
        with pytest.raises(MateuForbiddenException):
            _handler(*roles).handle(RunActionRq(**where, action_id=action))
    assert _handler("admin").handle(RunActionRq(**where, action_id=action)) is not None
