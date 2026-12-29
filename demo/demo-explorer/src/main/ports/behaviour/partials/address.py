# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_partial():
    page = MateuTest().open("/explorer/behaviour/partials/order")
    assert "Postcode" in str(page.component)
