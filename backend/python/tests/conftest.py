"""What every test of the suite is also a test of."""

from __future__ import annotations

import pytest

from mateu_ui.core.sync_handler import SyncHandler

from .drawn_and_accepted import believed


@pytest.fixture(autouse=True)
def what_is_drawn_without_an_input_is_not_believed(monkeypatch):
    """Whatever page a test draws: see ``drawn_and_accepted``."""
    handle, wrong = SyncHandler._handle_routed, []

    def handled(self, *args, **kwargs):
        answer = handle(self, *args, **kwargs)
        if hasattr(answer, "fragments"):
            wrong.extend(believed(self, answer))
        return answer

    monkeypatch.setattr(SyncHandler, "_handle_routed", handled)
    yield
    assert sorted({*wrong}) == [], "drawn with no input, and a request would still say it (editable_now)"
