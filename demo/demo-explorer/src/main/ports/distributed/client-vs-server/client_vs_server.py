# Set MATEU_SPECS_DIR to src/main/ports/distributed/client-vs-server/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_client_vs_server():
    page = MateuTest().open("/page")
    assert "/mf-fast" in str(page.component)
