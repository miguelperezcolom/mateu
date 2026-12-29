# Set MATEU_SPECS_DIR to src/main/ports/distributed/identity-across-remotes/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_identity_across_remotes():
    page = MateuTest().open("/page")
    assert "/id-none" in str(page.component)
