# Set MATEU_SPECS_DIR to remotes/static-remote/src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_static_bundle():
    page = MateuTest().open("/faq")
    assert "Frequently asked questions" in str(page.component)
