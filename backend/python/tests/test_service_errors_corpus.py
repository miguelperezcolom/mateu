"""The proxied leg of conformance/client/service-errors.json: what a failed call's body says — the
toast's message and the fields it names — read as Java, .NET and every client read it."""

import json
from pathlib import Path

import pytest

from mateu_ui.core.sync_handler.proxy import service_field_errors_of, service_message_of

CORPUS = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance" / "client" / "service-errors.json").read_text()
)


@pytest.mark.parametrize("case", CORPUS["cases"], ids=[c["name"] for c in CORPUS["cases"]])
def test_the_proxy_reads_an_error_body_as_the_browser_does(case):
    assert service_message_of(case["body"]) == case["message"]
    assert service_field_errors_of(case["body"]) == case["fieldErrors"]
