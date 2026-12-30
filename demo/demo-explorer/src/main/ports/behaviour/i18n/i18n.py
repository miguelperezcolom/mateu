# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_i18n():
    page = MateuTest().open("/explorer/behaviour/i18n/page")
    assert "A page written in YAML" in str(page.component)
