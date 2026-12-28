# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_rest_sources():
    page = MateuTest().open("/explorer/behaviour/rest-sources/planets")
    assert "Population" in str(page.component)
