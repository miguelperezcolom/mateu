# Set MATEU_SPECS_DIR to src/main/ports/distributed/version-skew/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_version_skew():
    page = MateuTest().open("/page")
    assert "/stock" in str(page.component)
