# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_template():
    page = MateuTest().open("/explorer/page-templates/welcome-page/welcome")
    assert page.component["metadata"]["template"]["type"] == "WelcomePage"
