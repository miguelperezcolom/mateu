# Set MATEU_SPECS_DIR to src/main/ports/distributed/remote-element-imports/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_remote_element_imports():
    page = MateuTest().open("/page")
    assert "/element" in str(page.component)
