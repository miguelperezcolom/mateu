# Set MATEU_SPECS_DIR to src/main/ports/distributed/content-slots/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_content_slots():
    page = MateuTest().open("/page")
    assert "No news today" in str(page.component)
