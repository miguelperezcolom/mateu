# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_template():
    page = MateuTest().open("/explorer/page-templates/collection-detail-page/artists")
    assert page.component["metadata"]["template"]["type"] == "CollectionDetailPage"
