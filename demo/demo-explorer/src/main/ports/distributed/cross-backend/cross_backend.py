# Set MATEU_SPECS_DIR to src/main/ports/distributed/cross-backend/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_cross_backend():
    page = MateuTest().open("/page")
    assert "/reports/sales" in str(page.component)
