# RUM ingestion corpus

`ingest.json` pins what a backend does with a `POST <baseUrl>/mateu/v3/client-metrics` body
(design: `design/rum.md`). Each case:

- `body` — the request body (a JSON value, or `bodyText` for a raw, possibly malformed, string);
- `config` — optional overrides (`maxSeries`);
- `expect.status` — 204 / 400;
- `expect.measurements` — the EXACT ordered list of recordings: `instrument`, `value` (in the
  recorded unit: seconds, or unitless for `mateu.rum.cls`; compare with a 1e-9 tolerance),
  `attributes` (exact map) and `traceId` (the trace the recording is made in, or absent);
- `expect.spans` — the `mateu.rum` spans written (`name`, `traceId`, `parentSpanId`,
  `durationMs`).

Every backend runs it against its pure normaliser, with a fresh series guard per case:
Java `ClientMetricsConformanceTest` (backend/shared/core), .NET `RumConformanceTests`,
Python `tests/test_rum_conformance.py`, TypeScript `test/rum.conformance.test.ts`.
Endpoint-level behaviour (404 when off, 413, 429, the `X-Mateu-Rum` header) is tested per backend
and, for the five Java adapters, by `AdapterParityITFoundation`.
