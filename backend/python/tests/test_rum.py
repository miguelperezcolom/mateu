"""Real User Monitoring, the endpoint and the recording (design/rum.md; Java ClientMetricsTest and
OtelTelemetry.recordRum). The normaliser itself is pinned by ``test_rum_conformance.py``.

- OFF by default: ``POST …/mateu/v3/client-metrics`` answers 404 and no answer carries ``X-Mateu-Rum``.
- ON: every Mateu answer carries ``X-Mateu-Rum: sample=<rate>;traces=<0|1>`` (exposed to CORS
  callers), the endpoint answers 204 / 400 / 413 / 429.
- Recording: the four histograms, recorded inside the browser trace's context (so exemplars link)
  and a ``mateu.rum`` CLIENT span child of the browser span — with fakes always, and with the real
  OpenTelemetry SDK where it is installed.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

fastapi = pytest.importorskip("fastapi")
from fastapi.testclient import TestClient  # noqa: E402

from mateu_ui.core import rum  # noqa: E402
from mateu_ui.fastapi import RumConfig, add_mateu  # noqa: E402
from mateu_ui.uidl import Message, button, title, ui  # noqa: E402

MODULE = sys.modules[__name__]
TRACEPARENT = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"
TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736"
SPAN_ID = "00f067aa0ba902b7"


@ui("rum-orders")
@title("Orders")
class RumOrders:
    note: str = ""

    @button()
    def place(self):
        return Message("placed")


@pytest.fixture(autouse=True)
def _no_rum_env(monkeypatch):
    for name in (rum.ENABLED_ENV, rum.SAMPLE_RATE_ENV, rum.TRACE_PROPAGATION_ENV, rum.SPANS_ENV,
                 rum.MAX_MEASUREMENTS_PER_MINUTE_ENV, rum.MAX_SERIES_ENV):
        monkeypatch.delenv(name, raising=False)


def client_with(**kwargs) -> TestClient:
    app = fastapi.FastAPI()
    add_mateu(app, MODULE, **kwargs)
    return TestClient(app)


def sync(c: TestClient, headers=None):
    return c.post(
        "/mateu/v3/sync/rum-orders",
        json={"route": "rum-orders", "actionId": "", "serverSideType": None, "componentState": {}},
        headers=headers or {},
    )


def report(*events, renderer="vaadin") -> dict:
    return {"v": 1, "renderer": renderer, "events": list(events)}


def action(total=412, **more) -> dict:
    return {"t": "action", "route": "/orders/:id", "action": "save", "total": total, **more}


# ── off (the default) ───────────────────────────────────────────────────────────────────────────


def test_off_by_default_no_header_and_the_endpoint_is_a_404():
    c = client_with()
    answer = sync(c)
    assert answer.status_code == 200
    assert rum.HEADER not in answer.headers
    posted = c.post("/mateu/v3/client-metrics", json=report(action()))
    assert posted.status_code == 404
    assert rum.HEADER not in posted.headers


def test_explicitly_off_wins_over_the_environment(monkeypatch):
    monkeypatch.setenv(rum.ENABLED_ENV, "true")
    c = client_with(rum=RumConfig(enabled=False))
    assert rum.HEADER not in sync(c).headers
    assert c.post("/mateu/v3/client-metrics", json=report(action())).status_code == 404


# ── on ──────────────────────────────────────────────────────────────────────────────────────────


def test_on_every_mateu_answer_carries_the_header_and_a_report_is_a_204():
    c = client_with(rum=RumConfig(enabled=True))
    answer = sync(c)
    assert answer.status_code == 200
    assert answer.headers[rum.HEADER] == "sample=0.1;traces=1"
    posted = c.post("/mateu/v3/client-metrics", json=report(action(traceparent=TRACEPARENT)))
    assert posted.status_code == 204
    assert posted.headers[rum.HEADER] == "sample=0.1;traces=1"
    # a refusal carries it too (a Mateu path), a non-Mateu path does not
    assert c.post("/mateu/v3/client-metrics", content=b"{").headers[rum.HEADER]
    assert rum.HEADER not in c.get("/not-mateu").headers


def test_rum_true_is_the_defaults_and_the_header_says_the_rate_and_traces():
    assert sync(client_with(rum=True)).headers[rum.HEADER] == "sample=0.1;traces=1"
    c = client_with(rum=RumConfig(enabled=True, sample_rate=1.0, trace_propagation=False))
    assert sync(c).headers[rum.HEADER] == "sample=1;traces=0"
    c = client_with(rum=RumConfig(enabled=True, sample_rate=7))
    assert sync(c).headers[rum.HEADER] == "sample=1;traces=1"


def test_the_environment_configures_it(monkeypatch):
    monkeypatch.setenv(rum.ENABLED_ENV, "true")
    monkeypatch.setenv(rum.SAMPLE_RATE_ENV, "0.25")
    monkeypatch.setenv(rum.TRACE_PROPAGATION_ENV, "false")
    monkeypatch.setenv(rum.SPANS_ENV, "false")
    monkeypatch.setenv(rum.MAX_MEASUREMENTS_PER_MINUTE_ENV, "7")
    monkeypatch.setenv(rum.MAX_SERIES_ENV, "3")
    assert sync(client_with()).headers[rum.HEADER] == "sample=0.25;traces=0"
    resolved = RumConfig().resolved()
    assert resolved == RumConfig(enabled=True, sample_rate=0.25, trace_propagation=False, spans=False,
                                 max_measurements_per_minute=7, max_series=3)
    # a given field wins over its variable; the others still come from the environment
    assert RumConfig(sample_rate=0.5).resolved().sample_rate == 0.5
    assert RumConfig(sample_rate=0.5).resolved().max_series == 3


def test_unreadable_environment_values_are_the_defaults(monkeypatch):
    monkeypatch.setenv(rum.SAMPLE_RATE_ENV, "lots")
    monkeypatch.setenv(rum.MAX_SERIES_ENV, "many")
    monkeypatch.setenv(rum.MAX_MEASUREMENTS_PER_MINUTE_ENV, "-5")
    monkeypatch.setenv(rum.SPANS_ENV, "whatever")
    resolved = RumConfig().resolved()
    assert resolved.enabled is False
    assert resolved.sample_rate == rum.DEFAULT_SAMPLE_RATE
    assert resolved.max_series == rum.DEFAULT_MAX_SERIES
    assert resolved.max_measurements_per_minute == 0
    assert resolved.spans is True  # a flag is true unless set to false
    assert RumConfig(sample_rate=float("nan")).resolved().sample_rate == rum.DEFAULT_SAMPLE_RATE


def test_rate_formatting_matches_java():
    assert rum.format_rate(0.1) == "0.1"
    assert rum.format_rate(1.0) == "1"
    assert rum.format_rate(0.0) == "0"
    assert rum.format_rate(0.12345) == "0.1235"  # four decimals at most (Java's %.4f)
    assert rum.header_value(RumConfig(enabled=False).resolved()) is None


def test_bad_bodies_are_400_and_big_ones_413():
    c = client_with(rum=RumConfig(enabled=True))
    assert c.post("/mateu/v3/client-metrics", content=b"").status_code == 400
    assert c.post("/mateu/v3/client-metrics", content=b"{\"events\": [").status_code == 400
    assert c.post("/mateu/v3/client-metrics", content=b"{\"events\": [NaN]}").status_code == 400
    assert c.post("/mateu/v3/client-metrics", json=[1, 2]).status_code == 400
    big = json.dumps(report(*[action(note="x" * 400) for _ in range(50)])).encode()
    assert len(big) > rum.MAX_BODY_BYTES
    assert c.post("/mateu/v3/client-metrics", content=big).status_code == 413


def test_a_streamed_body_over_the_cap_is_413_without_a_content_length():
    c = client_with(rum=RumConfig(enabled=True))

    def chunks():
        for _ in range(20):
            yield b"x" * 1024

    assert c.post("/mateu/v3/client-metrics", content=chunks()).status_code == 413


def test_a_text_plain_beacon_is_accepted():
    # the renderer's last-resort sendBeacon on pagehide: no JSON content type
    c = client_with(rum=RumConfig(enabled=True))
    answer = c.post("/mateu/v3/client-metrics", content=json.dumps(report(action())).encode(),
                    headers={"Content-Type": "text/plain;charset=UTF-8"})
    assert answer.status_code == 204


def test_any_base_url_under_the_mount_is_served_and_the_mount_prefix_too():
    c = client_with(rum=RumConfig(enabled=True), base_url="/crm")
    assert c.post("/crm/mateu/v3/client-metrics", json=report(action())).status_code == 204
    assert c.post("/crm/sales/mateu/v3/client-metrics", json=report(action())).status_code == 204


def test_the_minute_budget_counts_measurements_per_client_and_answers_429():
    c = client_with(rum=RumConfig(enabled=True, max_measurements_per_minute=4))
    # three phases = three measurements
    full = action(network=288, render=124)
    assert c.post("/mateu/v3/client-metrics", json=report(full)).status_code == 204
    assert c.post("/mateu/v3/client-metrics", json=report(full)).status_code == 429
    assert c.post("/mateu/v3/client-metrics", json=report(full)).status_code == 429


def test_cors_exposes_the_header():
    c = client_with(rum=RumConfig(enabled=True), cors_origins=["https://app.example.com"])
    answer = sync(c, headers={"Origin": "https://app.example.com"})
    exposed = [h.strip().lower() for h in answer.headers["access-control-expose-headers"].split(",")]
    assert "x-mateu-rum" in exposed
    assert "x-mateu-build" in exposed
    assert answer.headers[rum.HEADER] == "sample=0.1;traces=1"


def test_the_middleware_exposes_the_header_on_a_cors_the_app_added():
    headers = [(b"access-control-allow-origin", b"*"), (b"access-control-expose-headers", b"X-Other")]
    exposed = dict(rum.expose(headers, rum.HEADER))
    assert exposed[b"access-control-expose-headers"] == b"X-Other, X-Mateu-Rum"
    assert rum.expose(list(exposed.items()), rum.HEADER) == list(exposed.items())


# ── the endpoint's logic, without HTTP ───────────────────────────────────────────────────────────


class Clock:
    def __init__(self, now=1766400000500):
        self.now = now

    def __call__(self):
        return self.now


def test_the_budget_is_per_principal_else_address_and_resets_each_minute():
    recorded = []
    clock = Clock()
    metrics = rum.ClientMetrics(RumConfig(enabled=True, max_measurements_per_minute=2), clock=clock,
                                recorder=lambda m, s, spans: recorded.append((list(m), list(s), spans)))
    body = json.dumps(report(action(network=1, render=2, traceparent=TRACEPARENT))).encode()
    assert metrics.handle(body, "ana", "10.0.0.1") == 429
    # the measurements past the budget are dropped, and the span with them
    measurements, spans, with_spans = recorded[-1]
    assert [m.attributes[rum.PHASE] for m in measurements] == ["total", "network"]
    assert spans == [] and with_spans is True
    assert metrics.handle(body, "bob", "10.0.0.1") == 429  # another principal, its own budget
    assert len(recorded[-1][0]) == 2
    assert metrics.handle(body, None, "10.0.0.2") == 429
    assert metrics.handle(body, None, "10.0.0.2") == 429
    assert recorded[-1][0] == []
    clock.now += 60_000
    one = json.dumps(report(action())).encode()
    assert metrics.handle(one, None, "10.0.0.2") == 204
    assert rum.client_key(None, None) == "anonymous"
    assert rum.client_key(" ", "") == "anonymous"


def test_a_failing_recorder_never_fails_the_answer():
    def boom(*_):
        raise RuntimeError("exporter down")

    metrics = rum.ClientMetrics(RumConfig(enabled=True), recorder=boom)
    assert metrics.handle(json.dumps(report(action())).encode()) == 204


def test_telemetry_disabled_still_answers_204_and_records_nothing(monkeypatch):
    monkeypatch.setenv("MATEU_TELEMETRY_ENABLED", "false")
    called = []
    monkeypatch.setattr(rum, "record", lambda *a, **k: called.append(a))
    metrics = rum.ClientMetrics(RumConfig(enabled=True))
    assert metrics.handle(json.dumps(report(action())).encode()) == 204
    assert called == []


def test_the_series_cap_is_the_configured_one():
    metrics = rum.ClientMetrics(RumConfig(enabled=True, max_series=1))
    assert metrics.series.cap == 1
    assert metrics.series.admit("/a", "x") == ("/a", "x")
    assert metrics.series.admit("/b", "x") == ("_other", "_other")
    metrics.series.reset()
    assert metrics.series.admit("/b", "x") == ("/b", "x")


def test_traceparent_rules():
    assert rum.trace_of(TRACEPARENT) == (TRACE_ID, SPAN_ID)
    assert rum.trace_of(TRACEPARENT[:-2] + "03") == (TRACE_ID, SPAN_ID)  # sampled bit set
    assert rum.trace_of(TRACEPARENT[:-2] + "00") is None
    assert rum.trace_of("00-4bf92f3577b34da6a3ce929d0e0e4736-0000000000000000-01") is None
    assert rum.trace_of("01-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01") is None
    assert rum.trace_of(TRACEPARENT.upper()) is None
    assert rum.trace_of(None) is None


def test_booleans_and_strings_are_not_numbers_and_a_span_starts_at_the_input():
    body = report(
        {"t": "longtask", "route": "/", "value": True},
        {"t": "vital", "name": "LCP", "value": "1200", "route": "/"},
        action(total=412.5, network=100.5, render=False, start=1766400000123, traceparent=TRACEPARENT),
        action(total=10, start=1, traceparent=TRACEPARENT, outcome="error"),
        {"t": "longtask", "route": "/", "value": 10 ** 400},
    )
    result = rum.normalize(json.dumps(body), rum.SeriesGuard(), 1766400000500)
    # total + network of the first (render=false is no number), total of the second
    assert [m.instrument for m in result.measurements] == [rum.ACTION_DURATION] * 3
    first, second = result.spans
    assert first.duration_millis == 413  # Java's Math.round: half up
    assert first.start_epoch_millis == 1766400000123
    assert first.attributes == {
        "mateu.route.template": "/orders/:id", "mateu.action": "save", "mateu.renderer": "vaadin",
        "mateu.outcome": "ok", "mateu.rum.network_ms": 101,
    }
    # a start far from the server's clock is not trusted: the span ends now
    assert second.start_epoch_millis == 1766400000500 - 10
    assert rum.normalize(b"\xff\xfe", rum.SeriesGuard(), 0).status == 400
    assert rum.normalize("[" * 100_000 + "]" * 100_000, rum.SeriesGuard(), 0).status in (400, 204)


def test_only_the_first_fifty_events_count():
    body = report(*[{"t": "longtask", "route": "/", "value": 60} for _ in range(60)])
    assert len(rum.normalize(json.dumps(body), rum.SeriesGuard(), 0).measurements) == 50


# ── recording ───────────────────────────────────────────────────────────────────────────────────

otel_api = pytest.importorskip("opentelemetry.trace")


class FakeHistogram:
    def __init__(self, name, unit, description, buckets):
        self.name, self.unit, self.description, self.buckets = name, unit, description, buckets
        self.points = []

    def record(self, value, attributes=None, context=None):
        span_context = otel_api.get_current_span(context).get_span_context()
        self.points.append((value, attributes, span_context))


class FakeMeter:
    def __init__(self):
        self.histograms = {}

    def create_histogram(self, name, unit="", description="", *, explicit_bucket_boundaries_advisory=None):
        self.histograms[name] = FakeHistogram(name, unit, description, explicit_bucket_boundaries_advisory)
        return self.histograms[name]


class FakeMeterProvider:
    def __init__(self):
        self.meter = FakeMeter()

    def get_meter(self, scope):
        assert scope == "io.mateu"
        return self.meter


class OldMeter(FakeMeter):
    def create_histogram(self, name, unit="", description=""):  # an API before the bucket advice
        self.histograms[name] = FakeHistogram(name, unit, description, None)
        return self.histograms[name]


class OldMeterProvider(FakeMeterProvider):
    def __init__(self):
        self.meter = OldMeter()


class FakeSpan:
    def __init__(self, name, context, kind, attributes, start_time):
        self.name, self.kind, self.attributes, self.start_time = name, kind, attributes, start_time
        self.parent = otel_api.get_current_span(context).get_span_context()
        self.status = None
        self.end_time = None

    def set_status(self, status):
        self.status = status

    def end(self, end_time=None):
        self.end_time = end_time


class FakeTracer:
    def __init__(self):
        self.spans = []

    def start_span(self, name, context=None, kind=None, attributes=None, start_time=None):
        self.spans.append(FakeSpan(name, context, kind, attributes, start_time))
        return self.spans[-1]


class FakeTracerProvider:
    def __init__(self):
        self.tracer = FakeTracer()

    def get_tracer(self, scope):
        return self.tracer


def _ingest(*events, outcome="ok"):
    body = report(*events)
    return rum.normalize(json.dumps(body), rum.SeriesGuard(), 1766400000500)


def test_the_histograms_have_their_units_and_buckets_and_record_in_the_browser_trace():
    meters, tracers = FakeMeterProvider(), FakeTracerProvider()
    result = _ingest(
        action(network=288, render=124, start=1766400000123, traceparent=TRACEPARENT, outcome="error"),
        {"t": "vital", "name": "CLS", "value": 0.04, "route": "/"},
        {"t": "vital", "name": "LCP", "value": 1840, "route": "/"},
        {"t": "longtask", "route": "/", "value": 60},
    )
    rum.record(result.measurements, result.spans, True, meter_provider=meters, tracer_provider=tracers)
    h = meters.meter.histograms
    assert h[rum.ACTION_DURATION].unit == "s"
    assert h[rum.ACTION_DURATION].buckets == list(rum.RUM_SECONDS)
    assert h[rum.WEB_VITAL_DURATION].unit == "s"
    assert h[rum.LONG_TASK_DURATION].unit == "s"
    assert h[rum.CLS].unit == "1"
    assert h[rum.CLS].buckets == list(rum.CLS_BUCKETS)
    points = h[rum.ACTION_DURATION].points
    assert [p[0] for p in points] == pytest.approx([0.412, 0.288, 0.124])
    for _, _, span_context in points:
        assert format(span_context.trace_id, "032x") == TRACE_ID
        assert format(span_context.span_id, "016x") == SPAN_ID
        assert span_context.is_remote and span_context.trace_flags.sampled
    (cls_value, cls_attributes, cls_context) = h[rum.CLS].points[0]
    assert cls_value == pytest.approx(0.04)
    assert not cls_context.is_valid  # a page-level event is in no trace
    (span,) = tracers.tracer.spans
    assert span.name == "mateu.rum save /orders/:id"
    assert span.kind is otel_api.SpanKind.CLIENT
    assert format(span.parent.trace_id, "032x") == TRACE_ID
    assert format(span.parent.span_id, "016x") == SPAN_ID
    assert span.start_time == 1766400000123 * 1_000_000
    assert span.end_time - span.start_time == 412 * 1_000_000
    assert span.status.status_code is otel_api.StatusCode.ERROR
    assert span.attributes["mateu.rum.render_ms"] == 124


def test_spans_off_writes_none_and_an_old_api_gets_no_bucket_advice():
    meters, tracers = OldMeterProvider(), FakeTracerProvider()
    result = _ingest(action(traceparent=TRACEPARENT))
    rum.record(result.measurements, result.spans, False, meter_provider=meters, tracer_provider=tracers)
    assert tracers.tracer.spans == []
    assert meters.meter.histograms[rum.ACTION_DURATION].buckets is None
    assert len(meters.meter.histograms[rum.ACTION_DURATION].points) == 1


def test_the_remote_context_is_empty_without_a_trace():
    assert not otel_api.get_current_span(rum.remote_context(None, None)).get_span_context().is_valid
    assert not otel_api.get_current_span(rum.remote_context("0" * 32, "0" * 16)).get_span_context().is_valid


def test_without_opentelemetry_recording_is_a_no_op(monkeypatch):
    from mateu_ui.core import observability

    monkeypatch.setattr(observability, "_OTEL", False)
    meters = FakeMeterProvider()
    rum.record(_ingest(action()).measurements, [], True, meter_provider=meters)
    assert meters.meter.histograms == {}


# ── with the real SDK (where installed) ───────────────────────────────────────────────────────────


def test_with_the_sdk_the_histogram_carries_an_exemplar_of_the_browser_trace_and_the_span_is_its_child():
    pytest.importorskip("opentelemetry.sdk")
    from opentelemetry.sdk.metrics import MeterProvider
    from opentelemetry.sdk.metrics.export import InMemoryMetricReader
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import SimpleSpanProcessor
    from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

    # local providers (the globals belong to test_observability's fixture)
    reader = InMemoryMetricReader()
    meter_provider = MeterProvider(metric_readers=[reader])
    exporter = InMemorySpanExporter()
    tracer_provider = TracerProvider()
    tracer_provider.add_span_processor(SimpleSpanProcessor(exporter))

    result = _ingest(action(network=288, render=124, start=1766400000123, traceparent=TRACEPARENT))
    rum.record(result.measurements, result.spans, True, meter_provider=meter_provider,
               tracer_provider=tracer_provider)

    metrics = {
        m.name: m
        for rm in reader.get_metrics_data().resource_metrics
        for sm in rm.scope_metrics
        for m in sm.metrics
    }
    histogram = metrics[rum.ACTION_DURATION]
    assert histogram.unit == "s"
    points = {p.attributes["mateu.rum.phase"]: p for p in histogram.data.data_points}
    total = points["total"]
    assert total.sum == pytest.approx(0.412)
    assert list(total.explicit_bounds) == list(rum.RUM_SECONDS)
    assert dict(total.attributes) == {
        "mateu.route.template": "/orders/:id", "mateu.action": "save", "mateu.renderer": "vaadin",
        "mateu.rum.phase": "total", "mateu.outcome": "ok",
    }
    exemplars = getattr(total, "exemplars", None)
    if exemplars:  # an SDK with exemplars (trace-based filter): linked to the browser's trace
        assert format(exemplars[0].trace_id, "032x") == TRACE_ID
        assert format(exemplars[0].span_id, "016x") == SPAN_ID

    (span,) = exporter.get_finished_spans()
    assert span.name == "mateu.rum save /orders/:id"
    assert span.kind is otel_api.SpanKind.CLIENT
    assert format(span.context.trace_id, "032x") == TRACE_ID
    assert format(span.parent.span_id, "016x") == SPAN_ID
    assert span.parent.is_remote
    assert span.start_time == 1766400000123 * 1_000_000
    assert span.end_time - span.start_time == 412 * 1_000_000
    assert span.attributes["mateu.rum.network_ms"] == 288
    assert span.attributes["mateu.renderer"] == "vaadin"
