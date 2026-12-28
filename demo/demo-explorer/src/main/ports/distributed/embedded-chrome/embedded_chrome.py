# Set MATEU_SPECS_DIR to src/main/ports/distributed/embedded-chrome/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_embedded_chrome():
    page = MateuTest().open("/page")
    assert "COMPACT" in str(page.component)
