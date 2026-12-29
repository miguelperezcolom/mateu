# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_rest_actions():
    page = MateuTest().open("/explorer/behaviour/rest-actions/notes")
    assert "saveNote" in str(page.component)
