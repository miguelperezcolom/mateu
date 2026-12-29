# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_action_catalogue():
    page = MateuTest().open("/explorer/behaviour/action-catalogue/page")
    assert "behaviourPing" in str(page.component)
