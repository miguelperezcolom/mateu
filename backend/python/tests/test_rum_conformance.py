"""The Python half of the RUM ingestion corpus (``conformance/rum/README.md``): each case's body goes
through the PURE normaliser (``mateu_ui.core.rum.normalize``) with a fresh series guard, and the
status, the exact ordered measurements (instrument, value with a 1e-9 tolerance, attributes in
order, trace id) and the ``mateu.rum`` spans must be the corpus'. Java: ``ClientMetricsConformanceTest``."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import rum  # noqa: E402

CORPUS = Path(__file__).resolve().parents[3] / "conformance" / "rum" / "ingest.json"
DATA = json.loads(CORPUS.read_text(encoding="utf-8"))
NOW = 1766400000500


def test_the_corpus_and_the_port_agree_on_the_body_cap():
    assert DATA["maxEventsPerBody"] == rum.MAX_EVENTS_PER_BODY


@pytest.mark.parametrize("case", DATA["cases"], ids=[c["name"] for c in DATA["cases"]])
def test_rum_ingest_case(case):
    config = case.get("config") or {}
    guard = rum.SeriesGuard(config.get("maxSeries", rum.DEFAULT_MAX_SERIES))
    body = case["bodyText"] if "bodyText" in case else json.dumps(case["body"])
    result = rum.normalize(body, guard, NOW)
    expect = case["expect"]

    assert result.status == expect["status"]
    assert len(result.measurements) == len(expect["measurements"]), result.measurements
    for actual, wanted in zip(result.measurements, expect["measurements"]):
        assert actual.instrument == wanted["instrument"]
        assert actual.value == pytest.approx(wanted["value"], abs=1e-9)
        # exact map, and the same ORDER of keys
        assert list(actual.attributes.items()) == list(wanted["attributes"].items())
        assert actual.trace_id == wanted.get("traceId")
    assert [
        {"name": s.name, "traceId": s.trace_id, "parentSpanId": s.parent_span_id, "durationMs": s.duration_millis}
        for s in result.spans
    ] == expect["spans"]
