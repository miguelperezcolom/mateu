# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_rest_listing():
    page = MateuTest().open("/explorer/behaviour/rest-listing/check")
    assert "Orders over REST" in str(page.component)
