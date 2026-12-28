# Set MATEU_SPECS_DIR to src/main/ports/distributed/ui-modules/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_ui_modules():
    page = MateuTest().open("/page")
    assert "/helpdesk" in str(page.component)
