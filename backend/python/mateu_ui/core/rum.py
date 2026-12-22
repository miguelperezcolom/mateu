"""Real User Monitoring (RUM) — what the user WAITED, measured in the browser (design: ``design/rum.md``).

OFF unless enabled (``add_mateu(rum=RumConfig(enabled=True))`` or ``MATEU_RUM_ENABLED=true``). When
off: no ``X-Mateu-Rum`` header (the renderers install nothing) and ``POST …/mateu/v3/client-metrics``
answers 404 (a renderer reads it as "stop for this page"). When on, every response of a Mateu path
carries ``X-Mateu-Rum: sample=<rate>;traces=<0|1>``; a sampled browser tab posts batches of Web
Vitals, action timings and long tasks, which :func:`normalize` turns into OpenTelemetry histograms
(and ``mateu.rum`` spans) through the app's own OpenTelemetry — the API only, no SDK, no exporter.

:func:`normalize` is PURE (no OpenTelemetry type, no I/O) and pinned with Java's ``RumIngest``, .NET
and TypeScript by ``conformance/rum/ingest.json``. The body is a closed schema: only known event
types, known fields, numbers and validated identifiers survive — routes are templated with the same
rules as the request metric (:func:`mateu_ui.core.observability.route_template`), action ids and
routes are checked against a charset and a length, every enum against an allow-list, anything else
is ``_other``. A per-process :class:`SeriesGuard` caps the (route, action) pairs RUM may mint, since
the endpoint is open to anonymous callers.
"""

from __future__ import annotations

import json
import logging
import math
import os
import re
import threading
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Iterable, Mapping

from mateu_ui.core import observability

log = logging.getLogger("mateu_ui.rum")

# ── names (Java RumIngest / ClientMetrics) ──────────────────────────────────────────────────────

ACTION_DURATION = "mateu.rum.action.duration"
WEB_VITAL_DURATION = "mateu.rum.web_vital.duration"
CLS = "mateu.rum.cls"
LONG_TASK_DURATION = "mateu.rum.long_task.duration"

ROUTE_TEMPLATE = "mateu.route.template"
ACTION = "mateu.action"
RENDERER = "mateu.renderer"
PHASE = "mateu.rum.phase"
OUTCOME = "mateu.outcome"
VITAL = "mateu.rum.vital"

#: Every UI's base URL followed by this is the endpoint.
PATH_SUFFIX = "/mateu/v3/client-metrics"
#: The response header that tells a renderer RUM is on, and how.
HEADER = "X-Mateu-Rum"
MAX_BODY_BYTES = 16 * 1024
#: Events beyond this many in one body are ignored.
MAX_EVENTS_PER_BODY = 50
#: A duration above ten minutes is not a measurement, it is a bug or a forgery: dropped.
MAX_DURATION_MS = 600_000.0
MAX_CLS = 100.0
#: The series key part for page-level events (vitals, long tasks), which have no action.
PAGE = "__page__"
MAX_TRACKED_CLIENTS = 10_000

DEFAULT_SAMPLE_RATE = 0.1
DEFAULT_MAX_MEASUREMENTS_PER_MINUTE = 600
DEFAULT_MAX_SERIES = 500

ENABLED_ENV = "MATEU_RUM_ENABLED"
SAMPLE_RATE_ENV = "MATEU_RUM_SAMPLE_RATE"
TRACE_PROPAGATION_ENV = "MATEU_RUM_TRACE_PROPAGATION"
SPANS_ENV = "MATEU_RUM_SPANS"
MAX_MEASUREMENTS_PER_MINUTE_ENV = "MATEU_RUM_MAX_MEASUREMENTS_PER_MINUTE"
MAX_SERIES_ENV = "MATEU_RUM_MAX_SERIES"

_RENDERERS = frozenset(
    {"vaadin", "vaadin-aura", "redwood", "primer", "ui5", "slds", "react-native", "intellij", "vscode"}
)
_OUTCOMES = frozenset({"ok", "error", "cancelled"})
_DURATION_VITALS = frozenset({"lcp", "inp", "ttfb", "fcp"})

_ROUTE_CHARS = re.compile(r"[A-Za-z0-9_\-./:~]{1,200}")
_ACTION_CHARS = re.compile(r"[A-Za-z0-9_\-.:/#@]{1,128}")
_TRACEPARENT = re.compile(r"00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})")
_ZEROS = re.compile(r"0+")

#: Seconds buckets for what a user waits: 25 ms … 30 s.
RUM_SECONDS = (0.025, 0.05, 0.1, 0.2, 0.3, 0.5, 0.8, 1.0, 1.5, 2.0, 2.5, 4.0, 6.0, 10.0, 30.0)
#: CLS buckets around Google's 0.1 (good) and 0.25 (poor) thresholds.
CLS_BUCKETS = (0.01, 0.025, 0.05, 0.1, 0.15, 0.25, 0.5, 1.0)


# ── configuration ───────────────────────────────────────────────────────────────────────────────


def _bool_env(name: str) -> bool | None:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return None
    return raw.strip().lower() in ("1", "true", "yes")


def _flag_env(name: str) -> bool | None:
    """A flag that is TRUE unless set to false (Java ``ClientMetrics.flag``)."""
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return None
    return raw.strip().lower() not in ("false", "0", "no")


def _float_env(name: str) -> float | None:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return None
    try:
        return float(raw)
    except ValueError:
        log.warning("Mateu: %s=%r is not a number; using the default", name, raw)
        return None


def _int_env(name: str) -> int | None:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return None
    try:
        return int(raw)
    except ValueError:
        log.warning("Mateu: %s=%r is not a number; using the default", name, raw)
        return None


def _clamp_rate(rate: float | None) -> float:
    if rate is None or not math.isfinite(rate):
        return DEFAULT_SAMPLE_RATE
    return max(0.0, min(1.0, float(rate)))


@dataclass(frozen=True)
class RumConfig:
    """Real User Monitoring options of ``add_mateu(rum=...)``. A field left ``None`` is read from
    its environment variable, else its default:

    - ``enabled`` (``MATEU_RUM_ENABLED``, default ``False``) — RUM is opt-in;
    - ``sample_rate`` (``MATEU_RUM_SAMPLE_RATE``, ``0.1``) — the fraction of browser tabs that
      report, clamped to [0, 1];
    - ``trace_propagation`` (``MATEU_RUM_TRACE_PROPAGATION``, ``True``) — sampled tabs send a W3C
      ``traceparent`` so one click is one trace;
    - ``spans`` (``MATEU_RUM_SPANS``, ``True``) — write a ``mateu.rum <action> <route>`` span per
      traced action;
    - ``max_measurements_per_minute`` (``MATEU_RUM_MAX_MEASUREMENTS_PER_MINUTE``, ``600``) — per
      client (the principal, else the remote address); past it the rest is dropped and the answer
      is 429;
    - ``max_series`` (``MATEU_RUM_MAX_SERIES``, ``500``) — distinct (route template, action) pairs
      RUM may mint per process; past it new pairs are ``_other``.
    """

    enabled: bool | None = None
    sample_rate: float | None = None
    trace_propagation: bool | None = None
    spans: bool | None = None
    max_measurements_per_minute: int | None = None
    max_series: int | None = None

    def resolved(self) -> "RumConfig":
        """Every field set: the given value, else its environment variable, else the default."""

        def pick(value, env_value, default):
            if value is not None:
                return value
            return env_value if env_value is not None else default

        return RumConfig(
            enabled=bool(pick(self.enabled, _bool_env(ENABLED_ENV), False)),
            sample_rate=_clamp_rate(pick(self.sample_rate, _float_env(SAMPLE_RATE_ENV), DEFAULT_SAMPLE_RATE)),
            trace_propagation=bool(pick(self.trace_propagation, _flag_env(TRACE_PROPAGATION_ENV), True)),
            spans=bool(pick(self.spans, _flag_env(SPANS_ENV), True)),
            max_measurements_per_minute=max(0, int(pick(
                self.max_measurements_per_minute, _int_env(MAX_MEASUREMENTS_PER_MINUTE_ENV),
                DEFAULT_MAX_MEASUREMENTS_PER_MINUTE,
            ))),
            max_series=max(0, int(pick(self.max_series, _int_env(MAX_SERIES_ENV), DEFAULT_MAX_SERIES))),
        )


def format_rate(rate: float) -> str:
    """``0.1`` → ``"0.1"``, ``1.0`` → ``"1"`` (Java ``ClientMetrics.format``: four decimals at most)."""
    text = f"{rate:.4f}".rstrip("0")
    return text[:-1] if text.endswith(".") else text


def header_value(config: RumConfig) -> str | None:
    """The value of ``X-Mateu-Rum`` for the answers of a Mateu path, or None when RUM is off."""
    if not config.enabled:
        return None
    return f"sample={format_rate(_clamp_rate(config.sample_rate))};traces={1 if config.trace_propagation else 0}"


# ── the pure normaliser ─────────────────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class Measurement:
    """One recording: instrument, value in its unit (seconds, or unitless for CLS), attributes, and
    the trace (and browser span) it is recorded in, if any."""

    instrument: str
    value: float
    attributes: dict[str, str]
    trace_id: str | None = None
    parent_span_id: str | None = None


@dataclass(frozen=True)
class RumSpan:
    """A ``mateu.rum`` span standing for the browser's wait, child of the browser span."""

    name: str
    trace_id: str
    parent_span_id: str
    start_epoch_millis: int
    duration_millis: int
    attributes: dict[str, Any]


@dataclass(frozen=True)
class Result:
    """What a body comes to: the status to answer and what to record."""

    status: int
    measurements: list[Measurement] = field(default_factory=list)
    spans: list[RumSpan] = field(default_factory=list)


class SeriesGuard:
    """The (route template, action) pairs RUM has minted, capped."""

    def __init__(self, cap: int = DEFAULT_MAX_SERIES):
        self.cap = max(0, int(cap))
        self._keys: set[str] = set()
        self._lock = threading.Lock()

    def admit(self, route: str, action: str) -> tuple[str, str]:
        """(route, action) as measured: both ``_other`` past the cap."""
        key = route + " " + action
        with self._lock:
            if key not in self._keys:
                if len(self._keys) >= self.cap:
                    return observability.OTHER, observability.OTHER
                self._keys.add(key)
        return route, action

    def reset(self) -> None:
        with self._lock:
            self._keys.clear()


def _no_constants(name: str):
    # NaN / Infinity are not JSON (Java's parser refuses them): a malformed body
    raise ValueError(f"not JSON: {name}")


def normalize(body: str | bytes, guard: SeriesGuard, now: int) -> Result:
    """The body, normalised. ``now`` is the server's clock (epoch ms), for the spans' start."""
    if isinstance(body, (bytes, bytearray)):
        body = bytes(body).decode("utf-8", errors="replace")
    try:
        root = json.loads(body, parse_constant=_no_constants)
    except (ValueError, RecursionError):
        return Result(400)
    if not isinstance(root, dict):
        return Result(400)
    events = root.get("events")
    if not isinstance(events, list):
        return Result(400)
    renderer = _renderer(root.get("renderer"))
    measurements: list[Measurement] = []
    spans: list[RumSpan] = []
    for event in events[:MAX_EVENTS_PER_BODY]:
        if not isinstance(event, dict):
            continue
        kind = _text(event.get("t"))
        if kind == "vital":
            _vital(event, renderer, guard, measurements)
        elif kind == "action":
            _action(event, renderer, guard, now, measurements, spans)
        elif kind == "longtask":
            _long_task(event, renderer, guard, measurements)
    return Result(204, measurements, spans)


def _vital(event: Mapping, renderer: str, guard: SeriesGuard, out: list[Measurement]) -> None:
    name = _text(event.get("name"))
    if name is None:
        return
    name = name.lower()
    value = _number(event.get("value"))
    if value is None:
        return
    cls = name == "cls"
    if (value > MAX_CLS) if cls else (name not in _DURATION_VITALS or value > MAX_DURATION_MS):
        return
    route = guard.admit(_route(event.get("route")), PAGE)[0]
    if cls:
        out.append(Measurement(CLS, value, _page(route, renderer, None)))
    else:
        out.append(Measurement(WEB_VITAL_DURATION, value / 1000.0, _page(route, renderer, name)))


def _long_task(event: Mapping, renderer: str, guard: SeriesGuard, out: list[Measurement]) -> None:
    value = _number(event.get("value"))
    if value is None or value > MAX_DURATION_MS:
        return
    route = guard.admit(_route(event.get("route")), PAGE)[0]
    out.append(Measurement(LONG_TASK_DURATION, value / 1000.0, _page(route, renderer, None)))


def _action(event: Mapping, renderer: str, guard: SeriesGuard, now: int,
            out: list[Measurement], spans: list[RumSpan]) -> None:
    total = _number(event.get("total"))
    if total is None or total > MAX_DURATION_MS:
        return
    route, action = guard.admit(_route(event.get("route")), _action_id(event.get("action")))
    outcome = _outcome(event.get("outcome"))
    trace = trace_of(_text(event.get("traceparent")))
    trace_id, parent_span_id = trace if trace is not None else (None, None)
    phases: dict[str, float] = {"total": total}
    for phase in ("network", "render"):
        value = _number(event.get(phase))
        if value is not None and value <= MAX_DURATION_MS:
            phases[phase] = value
    for phase, value in phases.items():
        out.append(Measurement(
            ACTION_DURATION, value / 1000.0,
            {ROUTE_TEMPLATE: route, ACTION: action, RENDERER: renderer, PHASE: phase, OUTCOME: outcome},
            trace_id, parent_span_id,
        ))
    if trace_id is None or parent_span_id is None:
        return
    duration = _round(total)
    start = _number(event.get("start"))
    start_at = _round(start) if start is not None and abs(start - now) <= MAX_DURATION_MS else now - duration
    attributes: dict[str, Any] = {ROUTE_TEMPLATE: route, ACTION: action, RENDERER: renderer, OUTCOME: outcome}
    if "network" in phases:
        attributes["mateu.rum.network_ms"] = _round(phases["network"])
    if "render" in phases:
        attributes["mateu.rum.render_ms"] = _round(phases["render"])
    spans.append(RumSpan(span_name(action, route), trace_id, parent_span_id, start_at, duration, attributes))


def trace_of(traceparent: str | None) -> tuple[str, str] | None:
    """(trace id, span id) of a valid, SAMPLED W3C traceparent (version 00), else None — an
    unsampled trace is not one the backend keeps, so nothing links to it."""
    if traceparent is None:
        return None
    m = _TRACEPARENT.fullmatch(traceparent)
    if (m is None or _ZEROS.fullmatch(m.group(1)) or _ZEROS.fullmatch(m.group(2))
            or (int(m.group(3), 16) & 1) != 1):
        return None
    return m.group(1), m.group(2)


def span_name(action: str, route: str) -> str:
    return "mateu.rum " + action + " " + route


def _round(value: float) -> int:
    """Java's ``Math.round``: half up (Python's ``round`` is half to even)."""
    return int(math.floor(value + 0.5))


def _page(route: str, renderer: str, vital: str | None) -> dict[str, str]:
    attributes = {ROUTE_TEMPLATE: route, RENDERER: renderer}
    if vital is not None:
        attributes[VITAL] = vital
    return attributes


def _route(node: Any) -> str:
    raw = _text(node)
    template = observability.route_template(raw if raw is not None else "")
    return template if _ROUTE_CHARS.fullmatch(template) else observability.OTHER


def _action_id(node: Any) -> str:
    raw = _text(node)
    if not raw:
        return observability.LOAD
    return raw if _ACTION_CHARS.fullmatch(raw) else observability.OTHER


def _renderer(node: Any) -> str:
    raw = _text(node)
    if raw is None:
        return observability.OTHER
    name = raw.lower()
    return name if name in _RENDERERS else observability.OTHER


def _outcome(node: Any) -> str:
    raw = _text(node)
    if raw is None:
        return "ok"
    return raw if raw in _OUTCOMES else observability.OTHER


def _text(node: Any) -> str | None:
    return node if isinstance(node, str) else None


def _number(node: Any) -> float | None:
    """A finite, non-negative JSON number, else None (a string "1200" is not a number, nor is a
    JSON boolean — Python's ``bool`` being an ``int``)."""
    if isinstance(node, bool) or not isinstance(node, (int, float)):
        return None
    try:
        value = float(node)
    except OverflowError:
        return None
    return value if math.isfinite(value) and value >= 0 else None


# ── recording (OpenTelemetry API, optional) ─────────────────────────────────────────────────────

_instruments: dict[int, dict[str, Any]] = {}
_instruments_lock = threading.Lock()


def _histogram(meter, name: str, unit: str, description: str, buckets: Iterable[float]):
    try:
        return meter.create_histogram(name, unit=unit, description=description,
                                      explicit_bucket_boundaries_advisory=list(buckets))
    except TypeError:  # an API older than the advisory parameter (opentelemetry-api < 1.23)
        return meter.create_histogram(name, unit=unit, description=description)


def _rum_instruments(meter_provider=None) -> dict[str, Any]:
    from opentelemetry import metrics as _otel_metrics

    provider = meter_provider or _otel_metrics.get_meter_provider()
    with _instruments_lock:
        known = _instruments.get(id(provider))
        if known is None:
            meter = provider.get_meter(observability.SCOPE)
            known = {
                ACTION_DURATION: _histogram(
                    meter, ACTION_DURATION, "s",
                    "What a user waited for an action or a route load, measured in the browser: total"
                    " (input to paint), network and render", RUM_SECONDS),
                WEB_VITAL_DURATION: _histogram(
                    meter, WEB_VITAL_DURATION, "s", "Core Web Vitals in seconds: LCP, INP, TTFB, FCP",
                    RUM_SECONDS),
                LONG_TASK_DURATION: _histogram(
                    meter, LONG_TASK_DURATION, "s", "Main-thread long tasks (50 ms or more)", RUM_SECONDS),
                CLS: _histogram(
                    meter, CLS, "1", "Cumulative Layout Shift per page view, measured in the browser",
                    CLS_BUCKETS),
            }
            if len(_instruments) > 8:
                _instruments.clear()
            _instruments[id(provider)] = known
        return known


def remote_context(trace_id: str | None, span_id: str | None):
    """A fresh OpenTelemetry context whose current span is the browser's (remote, sampled) span, or
    an EMPTY context when there is none — never the context of the request that carried the report."""
    from opentelemetry import trace as _otel_trace
    from opentelemetry.context import Context

    if trace_id is None or span_id is None:
        return Context()
    parent = _otel_trace.SpanContext(
        trace_id=int(trace_id, 16), span_id=int(span_id, 16), is_remote=True,
        trace_flags=_otel_trace.TraceFlags(_otel_trace.TraceFlags.SAMPLED),
    )
    if not parent.is_valid:
        return Context()
    return _otel_trace.set_span_in_context(_otel_trace.NonRecordingSpan(parent), Context())


def record(measurements: Iterable[Measurement], spans: Iterable[RumSpan], with_spans: bool = True,
           meter_provider=None, tracer_provider=None) -> None:
    """Records the measurements in the histograms — each inside its trace's context, so a metric
    backend with exemplars links the bucket to the trace — and, ``with_spans``, writes the
    ``mateu.rum`` spans. The global providers unless given; a no-op without OpenTelemetry."""
    if not observability._OTEL:  # noqa: SLF001 - the optional dependency's flag
        return
    from opentelemetry import trace as _otel_trace

    instruments = _rum_instruments(meter_provider)
    for m in measurements:
        histogram = instruments.get(m.instrument)
        if histogram is not None:
            histogram.record(m.value, dict(m.attributes), context=remote_context(m.trace_id, m.parent_span_id))
    if not with_spans:
        return
    tracer = (tracer_provider.get_tracer(observability.SCOPE) if tracer_provider is not None
              else _otel_trace.get_tracer(observability.SCOPE))
    for s in spans:
        start_ns = s.start_epoch_millis * 1_000_000
        span = tracer.start_span(
            s.name, context=remote_context(s.trace_id, s.parent_span_id), kind=_otel_trace.SpanKind.CLIENT,
            attributes=dict(s.attributes), start_time=start_ns,
        )
        if s.attributes.get(OUTCOME) == "error":
            span.set_status(_otel_trace.Status(_otel_trace.StatusCode.ERROR))
        span.end(end_time=start_ns + s.duration_millis * 1_000_000)


# ── the endpoint's logic (framework-free) ───────────────────────────────────────────────────────


class RateLimiter:
    """Measurements per client per minute (fixed one-minute windows, at most MAX_TRACKED_CLIENTS)."""

    def __init__(self, clock: Callable[[], int]):
        self._clock = clock
        self._used: dict[str, int] = {}
        self._started = 0
        self._lock = threading.Lock()

    def admit(self, key: str, wanted: int, cap: int) -> int:
        now = self._clock()
        with self._lock:
            if now - self._started >= 60_000 or len(self._used) > MAX_TRACKED_CLIENTS:
                self._used.clear()
                self._started = now
            used = self._used.get(key, 0)
            granted = max(0, min(wanted, cap - used))
            self._used[key] = used + granted
            return granted

    def reset(self) -> None:
        with self._lock:
            self._used.clear()
            self._started = 0


def client_key(user: str | None, client: str | None) -> str:
    """The rate-limit key — the ONLY use of the principal and the address: neither reaches a metric."""
    if user and user.strip():
        return "user:" + user
    return "addr:" + client if client and client.strip() else "anonymous"


class ClientMetrics:
    """``POST <base>/mateu/v3/client-metrics`` of one ``add_mateu``: 404 when off, 400 for a body
    that is not a report, 413 above MAX_BODY_BYTES, 429 when the client's minute is spent (the
    measurements past it are dropped), else 204."""

    def __init__(self, config: RumConfig | None = None, clock: Callable[[], int] | None = None,
                 recorder: Callable[..., None] | None = None):
        self.config = (config or RumConfig()).resolved()
        self.clock = clock or (lambda: time.time_ns() // 1_000_000)
        self.series = SeriesGuard(self.config.max_series or 0)
        self.limiter = RateLimiter(lambda: self.clock())
        self._recorder = recorder

    @property
    def enabled(self) -> bool:
        return bool(self.config.enabled)

    @property
    def header(self) -> str | None:
        return header_value(self.config)

    def handle(self, body: bytes | None, user: str | None = None, client: str | None = None) -> int:
        if not self.enabled:
            return 404
        if not body:
            return 400
        if len(body) > MAX_BODY_BYTES:
            return 413
        result = normalize(body, self.series, self.clock())
        if result.status != 204:
            return result.status
        # one event is at most three measurements; the budget counts measurements
        wanted = len(result.measurements)
        allowed = self.limiter.admit(client_key(user, client), wanted, self.config.max_measurements_per_minute or 0)
        measurements = result.measurements[:allowed]
        spans = result.spans if allowed >= wanted else []
        try:
            if self._recorder is not None:
                self._recorder(measurements, spans, bool(self.config.spans))
            elif observability.enabled():
                record(measurements, spans, bool(self.config.spans))
        except Exception as e:  # noqa: BLE001 - telemetry never fails the answer
            log.debug("Could not record RUM measurements: %s", e)
        return 429 if allowed < wanted else 204


# ── the X-Mateu-Rum header (ASGI) ───────────────────────────────────────────────────────────────


class RumHeaderMiddleware:
    """Pure ASGI middleware, installed only when RUM is on: stamps ``X-Mateu-Rum`` on every response
    of a Mateu path (errors, 403s and 404s included) — like ``X-Mateu-Build`` — and adds it to
    ``Access-Control-Expose-Headers`` when CORS granted the origin."""

    def __init__(self, app, value: str):
        self.app = app
        self.value = value.encode("latin-1")

    async def __call__(self, scope, receive, send):
        from mateu_ui.core.version_skew import is_mateu_path

        if scope.get("type") != "http" or not is_mateu_path(scope.get("path")):
            await self.app(scope, receive, send)
            return

        async def send_with_rum(message):
            if message.get("type") == "http.response.start":
                headers = [(k, v) for k, v in message.get("headers") or () if k.lower() != b"x-mateu-rum"]
                headers.append((b"x-mateu-rum", self.value))
                if any(k.lower() == b"access-control-allow-origin" for k, _ in headers):
                    headers = expose(headers, HEADER)
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_rum)


def expose(headers: list[tuple[bytes, bytes]], header: str) -> list[tuple[bytes, bytes]]:
    """``headers`` with ``header`` listed in ``Access-Control-Expose-Headers``."""
    name = b"access-control-expose-headers"
    current = [v for k, v in headers if k.lower() == name]
    names = [n.strip() for v in current for n in v.decode("latin-1").split(",") if n.strip()]
    if any(n.lower() == header.lower() for n in names):
        return headers
    names.append(header)
    return [(k, v) for k, v in headers if k.lower() != name] + [(name, ", ".join(names).encode("latin-1"))]


__all__ = [
    "ACTION_DURATION", "CLS", "ClientMetrics", "HEADER", "LONG_TASK_DURATION", "MAX_BODY_BYTES",
    "MAX_EVENTS_PER_BODY", "Measurement", "PATH_SUFFIX", "Result", "RumConfig", "RumHeaderMiddleware",
    "RumSpan", "SeriesGuard", "WEB_VITAL_DURATION", "header_value", "normalize", "record", "trace_of",
]
