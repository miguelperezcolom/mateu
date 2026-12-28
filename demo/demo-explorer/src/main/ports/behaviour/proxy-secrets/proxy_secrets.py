# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_proxy_secrets():
    page = MateuTest().open("/explorer/behaviour/proxy-secrets/vault")
    assert "Direct from the browser" in str(page.component)
