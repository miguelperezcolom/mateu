---
title: "Real User Monitoring, client errors and one trace per click"
description: "Opt-in RUM for Mateu: Core Web Vitals, what each click costs the user (network vs render), route loads and long tasks, as OpenTelemetry histograms — plus the client-error log and the browser's traceparent, so one user action is one trace from the click to the database. Grafana (LGTM) and Datadog setups."
---

Server metrics tell you how long **the server** took. They do not tell you how long **the user
waited**: the network, the browser applying the answer, the paint. On a slow laptop over hotel Wi-Fi
a 40 ms answer is a two-second click. Real User Monitoring (RUM) measures that wait in the browser,
sends it back to your Mateu backend, and records it through **your** OpenTelemetry — next to the
server's span and metrics, and linked to them by trace id.

**Status:** new in 3.5, opt-in (off by default). Backends: Java (Spring MVC, WebFlux, Micronaut,
Quarkus, Helidon MP), .NET, Python and TypeScript. Renderers: Vaadin, Vaadin Aura and Redwood.
Design note: `design/rum.md`.

![The Mateu RUM dashboard in Grafana](/images/docs/observability/rum-dashboard.png)

## What you get

| Measured in the browser | Recorded as | Attributes |
|---|---|---|
| **LCP, INP, FCP, TTFB** (once per page view) | `mateu.rum.web_vital.duration` (histogram, s) | `mateu.rum.vital`, `mateu.route.template`, `mateu.renderer` |
| **CLS** | `mateu.rum.cls` (histogram, unitless) | `mateu.route.template`, `mateu.renderer` |
| **Each action**: user input → answer → applied → painted | `mateu.rum.action.duration` (histogram, s) | `mateu.rum.phase` = `total` / `network` / `render`, `mateu.action`, `mateu.route.template`, `mateu.outcome` (`ok`, `error`, `cancelled`), `mateu.renderer` |
| **Each route load** (a load is the action `__load__`, as in the server metric) | same instrument | same |
| **Long tasks** (≥ 50 ms of blocked main thread) | `mateu.rum.long_task.duration` (histogram, s) | `mateu.route.template`, `mateu.renderer` |
| **The browser's wait for an action**, as a span | span `mateu.rum <action> <route template>` (kind CLIENT) | phases in ms, outcome, renderer |

Prometheus names: `mateu_rum_action_duration_seconds_bucket`, `mateu_rum_web_vital_duration_seconds_bucket`,
`mateu_rum_cls_bucket`, `mateu_rum_long_task_duration_seconds_bucket`.

An action's **total** starts at the user's input (`pointerdown`, `keydown` or `submit` less than a
second before the request) — or when the request is sent, for a trigger — and ends at the first
frame painted after the answer was applied (`requestAnimationFrame` + a task). **network** is request
to answer, retries included; **render** is answer to paint. Background calls (polls, live refresh)
are not measured.

## Turn it on

RUM records through the same OpenTelemetry plumbing as the [request span and metrics](/deploy/observability/):
set that up first. Then switch RUM on in the backend — the browser learns it from the answers
(`X-Mateu-Rum: sample=0.1;traces=1`), there is nothing to configure in the page.

### Java (every adapter)

```properties
mateu.rum.enabled=true
mateu.rum.sample-rate=0.1          # share of browser tabs that report (default 0.1 when enabled)
# mateu.rum.trace-propagation=true # sampled tabs send a W3C traceparent (default true)
# mateu.rum.spans=true             # write the mateu.rum span per action (default true)
# mateu.rum.max-measurements-per-minute=600   # per client (user, else address); 429 past it
# mateu.rum.max-series=500         # distinct (route, action) pairs RUM may create
```

Any Mateu setting source works (`application.properties`, `-D`, `MATEU_RUM_ENABLED=true`).

### .NET

```csharp
builder.Services.AddMateu(o => { o.Rum.Enabled = true; o.Rum.SampleRate = 0.1; });
```

or `Mateu:Rum:Enabled` / `Mateu:Rum:SampleRate` in configuration, or `MATEU_RUM_ENABLED`,
`MATEU_RUM_SAMPLE_RATE`. Listen to the `Mateu` meter and source as for the request metrics.

### Python

```python
from mateu_ui.fastapi import add_mateu, RumConfig
add_mateu(app, views, rum=RumConfig(enabled=True, sample_rate=0.1))
```

or `MATEU_RUM_ENABLED=true`. Recording needs `mateu-ui[otel]` and an SDK, like the request metrics.

### TypeScript

```ts
new MateuHttp([Products, Orders], { rum: { enabled: true, sampleRate: 0.1 } })
```

or `MATEU_RUM_ENABLED=true`.

### Sampling and cost

The first answer with the header decides, **once per tab** (kept in `sessionStorage`, re-rolled when
the rate changes). An unsampled tab — and every tab while RUM is off — installs no observer, no
listener and no timer. A sampled tab uses five passive `PerformanceObserver`s, three listeners that
store a timestamp, one `requestAnimationFrame` per measured action and a 10 s batch timer; reports go
out with `fetch` `keepalive` (with the Bearer, like every Mateu call) every 10 s, at 30 events, and
when the page is hidden. At most 200 events a minute leave a page.

Rates: 1.0 is fine for a back office with a few hundred users; 0.01–0.1 for anything public.

## Privacy

- **No PII.** The user (or the client address) is the rate-limit key only — never an attribute,
  never in a span.
- **No field values, no free text.** The report is a closed schema: event types, numbers, the app's
  own action ids and route templates. The server keeps nothing it does not know.
- **Route templates, not URLs.** `/orders/42/edit?tab=2` leaves the browser as `/orders/:id/edit`,
  and the server templates it again — an id cannot be smuggled in.
- **Bounded cardinality.** Every attribute is validated against an allow-list or a charset and
  length, else `_other`; at most `mateu.rum.max-series` (route, action) pairs, then `_other`.
- **No attribution data** (no element selectors, no resource URLs, no user agent).

## One click, one trace

In a sampled tab, every Mateu request carries a fresh W3C `traceparent` — one per action, shared by
its retries, and only to backends trusted with the user's credentials. The backend already continues
an incoming `traceparent`, so **the Mateu span and everything under it — JDBC, HTTP calls, messages,
an EventConductor process started from the action — join the browser's trace**. Then:

- the RUM report of that action carries the same `traceparent`: the histograms are recorded **in
  that trace's context** (an exemplar links the latency bucket to the trace) and the
  `mateu.rum <action> <route>` span is written as a child of the browser's span, from the click to
  the paint;
- if the user saw an error, the [client-error](/ux-patterns/client-error-log/) line carries the same
  `traceparent`, and the backend writes it **inside that trace's context**: a log appender that
  stamps trace ids (the OpenTelemetry Java agent's, Spring Boot's, Datadog's) puts the trace id on the
  line, so the log links to the trace with no parsing.

![One click in Tempo: the browser's wait, Mateu, the HTTP call and the query](/images/docs/observability/rum-trace.png)

Why only sampled tabs: a browser that sends `traceparent` decides sampling for the whole trace. With
the usual parent-based samplers `…-00` would drop every server trace and `…-01` would keep every one.
Sending `-01` from sampled tabs only means RUM off changes nothing, and RUM on keeps the traces of the
measured sessions — bounded by the rate. (The first request of a tab's first page carries none: the
decision comes with its answer.)

## Grafana (Loki, Tempo, Prometheus) — the demo stack

`demo/demo-observability` is a runnable showcase: an order desk whose actions call a downstream
service over HTTP and the database, plus an action whose server takes longer than the browser waits
(a timeout the user sees).

```bash
cd backend && mvn install -DskipTests                 # once (the demo tracks master)
cd demo/demo-observability/observability && docker compose up -d   # grafana/otel-lgtm
cd .. && ./observability/run.sh                       # the app, with the OpenTelemetry Java agent
```

Open http://localhost:8660, click around, press **Monthly report** (it times out), then Grafana at
http://localhost:3000 → *Dashboards › Mateu › Mateu — Real User Monitoring*
(`observability/grafana/dashboards/mateu-rum.json`, provisioned):

1. **Core Web Vitals** p75 with Google's thresholds, long tasks per minute.
2. **Action latency** and **route load** p75 — click a point (an exemplar) to open its trace.
3. **Network vs render**, and **browser vs server** p95 per action: the gap is what server metrics
   never showed.
4. **Slowest actions and routes** (p95 table).
5. **client-error** lines from Loki: open one, follow its `trace_id` to Tempo — the trace shows the
   server still working on the request the browser gave up on.

The agent's settings in `run.sh`:

```bash
java -javaagent:opentelemetry-javaagent.jar \
  -Dotel.service.name=mateu-observability-demo \
  -Dotel.exporter.otlp.endpoint=http://localhost:4318 \
  -Dotel.exporter.otlp.protocol=http/protobuf \
  -Dotel.logs.exporter=otlp \
  -jar target/demo-observability-1.0-SNAPSHOT.jar
```

`otel.logs.exporter=otlp` ships the `mateu.client` logger's lines to Loki with their trace ids. Without
it (lines shipped from stdout by Promtail/Alloy), add a Loki derived field that turns
`"traceparent":"00-(\w{32})-` into a link to Tempo.

The example dashboard works on any Prometheus/Mimir with the metric names above; enable exemplar
storage (`--enable-feature=exemplar-storage`) to get the click-through to traces.

## Datadog

Datadog takes the same data over OTLP: point the OpenTelemetry Java agent (or the .NET / Python SDK)
at the **Datadog Agent**, which has an OTLP receiver.

```yaml
# datadog.yaml (or the equivalent DD_OTLP_CONFIG_* environment variables)
otlp_config:
  receiver:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317
      http:
        endpoint: 0.0.0.0:4318
  logs:
    enabled: true          # the client-error lines, with their trace ids
  metrics:
    histograms:
      mode: distributions  # p75/p95 of mateu.rum.* across hosts
logs_enabled: true
```

```bash
java -javaagent:opentelemetry-javaagent.jar \
  -Dotel.service.name=backoffice \
  -Dotel.exporter.otlp.endpoint=http://datadog-agent:4318 \
  -Dotel.exporter.otlp.protocol=http/protobuf \
  -Dotel.logs.exporter=otlp \
  -Dotel.resource.attributes=deployment.environment=prod,service.version=1.4.2 \
  -jar app.jar
```

What you see there:

- **APM**: the trace of one click — the `mateu.rum` span (the user's wait), the Mateu span, the
  database and HTTP spans; **Logs** correlated with it (*Logs* tab of the trace), including the
  `client-error` line of a failure, because the OTLP logs carry the trace id.
- **Metrics**: `mateu.rum.action.duration`, `mateu.rum.web_vital.duration`, `mateu.rum.cls` and
  `mateu.rum.long_task.duration` as distributions, e.g.
  `p75:mateu.rum.action.duration{mateu.rum.phase:total} by {mateu.action}` — RUM-like latency
  without Datadog's browser SDK. Datadog has no exemplars; go from a slow action to its traces with
  an APM query on `resource_name:"mateu.rum save /orders/:id"`.

If you also run **Datadog's own RUM browser SDK** with `allowedTracingUrls`, it injects its own trace
headers: set `mateu.rum.trace-propagation=false` so the two do not compete, and keep Mateu's RUM for
the per-action phases.

## The endpoint

`POST <baseUrl>/mateu/v3/client-metrics` under any UI's base URL, protected like every other
`/mateu/v3` call; 404 when RUM is off (the renderers stop for the page), 413 above 16 KiB, 400 for a
body that is not a report, 429 past the per-client cap, else 204. The wire format and the rules every
backend applies are pinned by `conformance/rum/ingest.json`.
