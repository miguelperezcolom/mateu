# Set MATEU_SPECS_DIR to src/main/ports/distributed/remote-menu/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_remote_menu():
    page = MateuTest().exchange({"route": ""})
    assert "/inventory" in str(page)
