# Set MATEU_SPECS_DIR to src/main/ports/distributed/credential-scope/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_credential_scope():
    page = MateuTest().open("/page")
    assert "/id-none" in str(page.component)
