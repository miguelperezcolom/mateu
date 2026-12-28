# Set MATEU_SPECS_DIR to src/main/ports/distributed/several-mounts/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_several_mounts():
    page = MateuTest().open("/page")
    assert "/yaml-mount" in str(page.component)
