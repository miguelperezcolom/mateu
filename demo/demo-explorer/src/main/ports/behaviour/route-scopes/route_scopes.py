# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_route_scopes():
    page = MateuTest().open("/explorer/behaviour/route-scopes/planet")
    assert "state.climate" in str(page.component)
