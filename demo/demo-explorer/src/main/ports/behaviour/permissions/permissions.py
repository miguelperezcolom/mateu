# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_permissions():
    page = MateuTest().open("/explorer/behaviour/permissions/yaml-payroll")
    assert "employeeName" in str(page.component)
