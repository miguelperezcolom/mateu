# Real User Monitoring (RUM) — design note

> **Status:** approved for the 3.5 line (2026-12-22). Opt-in, off by default, on every backend
> (Java — the five adapters —, .NET, Python, TypeScript) and in the shared web lib (Vaadin, Vaadin
> Aura) plus Redwood. Docs: `doc/src/content/docs/deploy/real-user-monitoring.md`.
> Corpus: `conformance/rum/ingest.json`.

## 1. Why

Mateu already measures every request **on the server**: one span `mateu <action> <route template>`
and `mateu.request.duration` / `mateu.request.errors` (`deploy/observability.md`). That tells how
long the server took. It does not tell how long **the user waited**: the network, the browser
parsing the answer, Lit rendering it, the paint. On a slow laptop over hotel Wi-Fi a 40 ms server
answer is a two-second click. Nor does it tell whether the screen jumps under the user's finger
(CLS) or freezes (long tasks, INP).

The renderers already report what goes *wrong* (`POST …/mateu/v3/client-log`, the `client-error`
log line). RUM adds what is merely *slow*, and ties both to the server's trace of the same click.

## 2. What is measured

| Measurement | Where it is taken | Server instrument |
|---|---|---|
| **LCP, INP, CLS, TTFB, FCP** (Core Web Vitals + two loading ones) | `PerformanceObserver` in the page (own ~200-line collector, see §8) | `mateu.rum.web_vital.duration` (s, `mateu.rum.vital` = `lcp`/`inp`/`ttfb`/`fcp`), `mateu.rum.cls` (unitless) |
| **Per-action perceived latency**: user input → answer → DOM updated → **painted** | the transport (`HttpService`), the user input timestamp from a capture-phase listener | `mateu.rum.action.duration` (s), `mateu.rum.phase` = `total` / `network` / `render` |
| **Route / screen load** (a load is the action `""`, measured as `__load__` exactly like the server's request metric) | same | same instrument, `mateu.action=__load__` |
| **Long tasks** (≥ 50 ms of blocked main thread) | `PerformanceObserver('longtask')` | `mateu.rum.long_task.duration` (s) |

Phases of one action:

```
 user input ─────────────── request sent ── answer received ── fragments applied ── next paint
 (pointerdown/keydown/submit)  │                │                                        │
 │◄──────────────────────────── total ──────────────────────────────────────────────────►│
                               │◄── network ───►│◄──────────────── render ──────────────►│
```

- **start** = the timestamp of the last user input (`pointerdown`, `keydown`, `submit`, captured on
  `window`) if it happened less than 1 s before the request; otherwise (a trigger, a poll) the moment
  the request was sent. Background calls (polls, live refresh) are not measured.
- **network** = request sent → answer received (retries included: that is what the user waited).
- **render** = answer received → fragments handed to the components → the components' Lit updates
  (microtasks) → `requestAnimationFrame` → `setTimeout(0)`: the first moment after the browser has
  painted the new frame. This is the "next paint" idiom that web-vitals' INP uses as well.
- **outcome** = `ok`, `error` (a transport failure or an error answer from the error boundary) or
  `cancelled` (the view moved on; measured, because the user did wait).

Everything is measured in milliseconds in the browser and recorded in **seconds** on the server
(OTel/Prometheus convention), except CLS (unitless).

### Not measured (on purpose)

- No resource timing, no element selectors or "attribution" (they name DOM nodes and may carry
  text), no user agent string (the `renderer` name is the only client dimension), no screen size.
- SSE (streamed) actions in v1: their "done" is a stream end, not a paint. Their first answer is
  measured on the server as today.

## 3. Wire format

### 3.1 Server → client: `X-Mateu-Rum` (a transport header)

Every response of a Mateu path carries, **only when RUM is on**:

```
X-Mateu-Rum: sample=0.1;traces=1
```

- `sample` — the fraction of browser sessions (tabs) that report, `0 < sample ≤ 1`.
- `traces` — `1` when the sampled sessions propagate a W3C `traceparent` (§5), `0` otherwise.

No header = RUM off; the renderer installs nothing. A header, not a wire field: no schema change, it
rides on every answer (refusals and errors included) exactly like `X-Mateu-Build`, and every
renderer already reads response headers. It is added to `Access-Control-Expose-Headers`.

### 3.2 Client → server: `POST <baseUrl>/mateu/v3/client-metrics`

```json
{
  "v": 1,
  "renderer": "vaadin",
  "events": [
    { "t": "vital", "name": "LCP", "value": 1840.2, "route": "/orders/:id" },
    { "t": "vital", "name": "CLS", "value": 0.04, "route": "/orders/:id" },
    { "t": "action", "route": "/orders/:id", "action": "save", "total": 412, "network": 288,
      "render": 124, "outcome": "ok", "start": 1766400000123,
      "traceparent": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01" },
    { "t": "action", "route": "/orders", "action": "", "total": 950, "network": 610, "render": 340,
      "outcome": "ok", "start": 1766400001000 },
    { "t": "longtask", "route": "/orders", "value": 183 }
  ]
}
```

Durations in ms, `start` in epoch ms. At most 50 events per body, 16 KiB per body.

### 3.3 Sibling endpoint, not an extension of client-log — why

We considered adding a `kind: "metric"` to `client-log`. We chose a **sibling endpoint** because the
two differ in exactly the things that matter operationally:

1. **Defaults.** client-log is on by default (an error must leave a trace); RUM is off by default.
   Two switches, and a 404 on one (the renderer's "stop reporting" signal) never silences the other.
2. **Privacy discipline.** client-log carries free text by design (messages, stacks, URLs, redacted).
   RUM must carry **none**: a closed, allow-listed schema on its own endpoint makes that promise
   auditable — the server keeps nothing it does not know, and nothing it keeps is text.
3. **Sinks.** Log lines vs. metrics and spans; different rate limits and volumes.

What they **share** (so it is one mechanism, not two): the path family under every UI's base URL,
the place in the security chain (after Spring Security etc. — protected like every `/mateu/v3`
call), the sender (`fetch` keepalive **with** the Bearer, `sendBeacon` only as last resort on
`pagehide` without a token), the "404/405 means off for this page" rule, and the per-client rate
limiting keyed on the principal, else the client address.

## 4. Sampling

- **Session sampling in the browser.** The first answer carrying `X-Mateu-Rum` decides, once per tab
  (`sessionStorage`, so a reload keeps the decision; re-rolled when the rate changes):
  `Math.random() < sample`. An unsampled tab installs no observer and sends nothing.
- **Default rate when enabled: 0.1** (`mateu.rum.sample-rate`). 100 % is fine for a back office with
  a few hundred users; 1–10 % for anything public.
- **Batching:** a sampled tab flushes every 10 s or at 30 events, and on `pagehide` /
  `visibilitychange→hidden` (final, keepalive). At most 200 events per minute per page are sent;
  the rest are dropped client-side (counted in the next batch's `dropped`, informational).
- **Server-side cap:** `mateu.rum.max-measurements-per-minute` (default 600) per client key; measurements past
  it are dropped and the answer is 429.

### Performance budget

Off (the default): **zero cost** — no observer, no listener, no timer; one header check per answer.
On but unsampled: the same. Sampled: five passive `PerformanceObserver`s, three capture-phase
listeners that store one timestamp, one `rAF`+`setTimeout` per measured action, a 10 s timer. No DOM
reads, no layout, all sending off the critical path (`keepalive` fetch).

## 5. Traces: one click, one trace

In a **sampled** tab with `traces=1`, every Mateu request (`/mateu/v3/sync` and `/sse`) carries a
fresh W3C `traceparent: 00-<trace-id>-<browser-span-id>-01`, generated with `crypto.getRandomValues`
— one per logical action (its retries share it). Only to backends trusted with the user's
credentials (`credentialScope.ts`), never to third-party REST sources.

- The server already continues an incoming `traceparent` (`OtelTelemetry.startRequest`, or the
  HTTP-server instrumentation of the agent / Spring Boot / ASP.NET): the Mateu span — and every DB,
  HTTP or messaging span beneath it — joins the browser's trace.
- The RUM report of that action carries the same `traceparent`. The server records the action's
  histograms **in that trace's context**, so a metric backend with exemplars (Prometheus/Mimir,
  Grafana) links the latency bucket to the trace; and, with `mateu.rum.spans=true` (default), writes
  a span **`mateu.rum <action> <route template>`** (kind `CLIENT`, parent = the browser span id,
  start = the user input, end = the paint; attributes `mateu.rum.network_ms`, `mateu.rum.render_ms`,
  `mateu.renderer`, `mateu.outcome`). In Tempo/Jaeger/Datadog the browser's wait sits next to the
  server span it caused.
- The **client-error** line of a failure carries the `traceparent` too (the existing field, now
  filled in sampled tabs), and the server writes it **inside that trace's context**: a log appender
  that stamps `trace_id`/`span_id` (the OTel Java agent, Spring Boot's, Datadog's) correlates the
  line with the trace with no parsing. For pipelines without that, a derived field on the
  `"traceparent":"00-<32 hex>` pattern does the same.

**Why only sampled tabs.** A browser that sends `traceparent` makes the sampling decision for the
whole trace: with the default `parentbased_*` samplers, `…-00` would *drop* every server trace and
`…-01` would *force* every one. Sending it only from sampled tabs with `-01` means: RUM off → the
backend samples exactly as before; RUM on → the traces of measured sessions are kept, bounded by
`sample`. The first request of a tab's first page carries none (the decision comes with its answer).

The browser span itself is not exported (Mateu ships no browser OTel SDK and no collector endpoint
in the browser — CORS, auth and a second pipeline). The `mateu.rum` span the server writes stands for
it; its parent id is the browser span id the server span also points to, so the two are siblings
under one trace (Tempo shows the browser span id as the trace's root).

## 6. Privacy

- **No PII.** The principal is used as the rate-limit key only; it is never an attribute, never in a
  span. No user id, no session id, no IP in any metric or span.
- **No field values, no free text.** The schema has no string the user typed: routes, action ids,
  renderer and enum values only, each validated against a charset and a length, else `_other`.
- **Route templates, never URLs.** The browser sends the Mateu route already templated
  (`/orders/42/edit` → `/orders/:id/edit`, query dropped); the server templates again with the same
  rules as the request metric (`TelemetryNames.routeTemplate`) — a client cannot smuggle an id.
- **Random trace ids** only.
- Opt-in by the operator (server config), not by the page.

## 7. Cardinality

| Attribute | Values |
|---|---|
| `mateu.route.template` | templated, `[A-Za-z0-9_\-./:~]{1,200}`, else `_other` |
| `mateu.action` | `__load__`, or `[A-Za-z0-9_\-.:/#@]{1,128}`, else `_other` |
| `mateu.renderer` | `vaadin`, `vaadin-aura`, `redwood`, `primer`, `ui5`, `slds`, `react-native`, `intellij`, `vscode`, else `_other` |
| `mateu.rum.phase` | `total`, `network`, `render` |
| `mateu.outcome` | `ok`, `error`, `cancelled`, else `_other` |
| `mateu.rum.vital` | `lcp`, `inp`, `ttfb`, `fcp` |

Plus a per-process cap on distinct (route template, action) pairs RUM may mint,
`mateu.rum.max-series` (default 500): past it, new pairs are `_other`/`_other`. The endpoint is
reachable by anonymous callers (a session can expire), so the cap — not trust in the client — is
what bounds the series. Worst case: 500 pairs × 9 renderers × 3 phases × 4 outcomes, in practice
two orders of magnitude less.

## 8. Why our own collector and not the `web-vitals` package

`web-vitals` (Apache-2.0, ~2 KB brotli) is fine licence- and size-wise. We still wrote a small
collector (`libs/mateu/src/mateu/ui/infra/rum/vitals.ts`, ported to Redwood's `poc/rum.mjs`):

- The monorepo lockfile is a bundle-freshness source for Vaadin and Vaadin Aura, Primer/UI5/SLDS have
  lockfiles of their own and Redwood's `poc/` is plain `.mjs` bundled by hand into AMD — a dependency
  would land in four lockfiles and a vendored copy.
- We need final values only, no attribution (attribution is where DOM names leak in).
- The collector is a pure reducer over `PerformanceEntry`-shaped objects, unit-tested with fake
  entries. It follows web-vitals' definitions: LCP = last `largest-contentful-paint` before the first
  input or hide; CLS = largest session window (1 s gap, 5 s cap) of `layout-shift` without recent
  input; INP = the worst interaction latency, ignoring one per 50 interactions (p98), from `event`
  entries with an `interactionId` (`durationThreshold: 40`); TTFB = `responseStart` of the navigation
  entry; FCP = the `first-contentful-paint` paint entry. Values are reported once, on hide.

## 9. Configuration per backend

| | Java (`MateuSettings`: property, `-D`, env) | .NET (`MateuOptions.Rum` / `Mateu:Rum:*`) | Python (`add_mateu(rum=…)` / env) | TypeScript (`MateuHttp` options / env) |
|---|---|---|---|---|
| on/off (default off) | `mateu.rum.enabled` | `Rum.Enabled` | `RumConfig(enabled=…)` | `rum.enabled` |
| sample rate (0.1) | `mateu.rum.sample-rate` | `Rum.SampleRate` | `sample_rate` | `rum.sampleRate` |
| traceparent from sampled tabs (true) | `mateu.rum.trace-propagation` | `Rum.TracePropagation` | `trace_propagation` | `rum.tracePropagation` |
| `mateu.rum` spans (true) | `mateu.rum.spans` | `Rum.Spans` | `spans` | `rum.spans` |
| per-client measurements/min (600) | `mateu.rum.max-measurements-per-minute` | `Rum.MaxMeasurementsPerMinute` | `max_measurements_per_minute` | `rum.maxMeasurementsPerMinute` |
| series cap (500) | `mateu.rum.max-series` | `Rum.MaxSeries` | `max_series` | `rum.maxSeries` |

Env everywhere: `MATEU_RUM_ENABLED`, `MATEU_RUM_SAMPLE_RATE`, … RUM records through the same
OpenTelemetry plumbing as the request metric: no SDK, no exporter, nothing recorded without the
app's own. `mateu.telemetry.enabled=false` turns RUM's recording off too (the endpoint still
answers 204, so renderers do not retry).

## 10. Parity

`conformance/rum/ingest.json` pins the ingestion: a body in → the status and the exact list of
measurements (instrument, value in the recorded unit, attributes, trace id) and spans out. Every
backend runs it against its pure normaliser; the Java adapters' parity contract
(`AdapterParityITFoundation`) checks the endpoint and the header on the five adapters.

## 11. Out of scope / later

- A browser OTel exporter (the browser span as a real span) — only if users ask; it needs a
  collector endpoint reachable from browsers.
- RUM in React Native and IntelliJ (they are not browsers: no Web Vitals; per-action timing could
  come later with the same endpoint).
- Client-log for the ports (.NET, Python, TypeScript don't serve `client-log` yet — pre-existing).
- RUM in the Primer, SLDS and UI5 renderers: they run on the shared React renderer
  (`frontend/web/react-renderer`, also React Native's), not on the lib's HTTP client, so they neither
  send a `traceparent` nor report yet. The same controller (`rum.ts` is dependency-injected) can be
  wired into that renderer's transport in a follow-up.
- The ports accept the report whatever its `Content-Type` (`fetch` keepalive with a JSON body is sent
  as `application/json`, but a `sendBeacon` fallback would be `text/plain`); Java does too.
- Redwood settles an action when `callMateu` hands the answer to its chain: a chain that awaits more
  network afterwards (lookups) is not counted in `render`.
