# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_field_type_catalogue():
    page = MateuTest().open("/explorer/behaviour/field-type-catalogue/page")
    assert "name@example.com" in str(page.component)
