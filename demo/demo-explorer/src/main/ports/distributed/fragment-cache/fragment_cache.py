# Set MATEU_SPECS_DIR to src/main/ports/distributed/fragment-cache/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_fragment_cache():
    page = MateuTest().open("/page")
    assert "/mf-cached-shared" in str(page.component)
