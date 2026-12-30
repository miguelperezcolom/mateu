# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_environments():
    page = MateuTest().open("/explorer/behaviour/environments/where")
    assert "Served by" in str(page.component)
