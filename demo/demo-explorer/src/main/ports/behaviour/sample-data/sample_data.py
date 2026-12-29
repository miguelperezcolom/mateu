# Set MATEU_SPECS_DIR to src/main/resources/specs/ui before opening the layout.
from mateu_ui.testing import MateuTest


def test_sample_data():
    page = MateuTest().open("/explorer/behaviour/sample-data/forecast")
    assert "Forecast" in str(page.component)
