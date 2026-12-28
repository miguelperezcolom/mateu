# Set MATEU_SPECS_DIR to ../../conformance/matrix/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_gallery():
    page = MateuTest().open("/gallery/overview")
    assert "Overview" in str(page.component)
