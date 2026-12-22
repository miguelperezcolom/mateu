# demo-observability — Real User Monitoring and one trace per click

An order desk that shows what Mateu's observability looks like end to end: what the **user** waited
(Real User Monitoring), the errors they **saw** (the client-error log), and **one trace per click**,
from the browser to the database and back.

- **Order desk** (`/desk`): *Check stock* and *Place order* call a downstream service over HTTP
  (`/inventory`, in the same app so the demo stays one process) and the database (H2, JDBC).
  *Monthly report* takes 2.5 s on the server, but the action gives up after 1 s
  (`@Action(timeoutMillis = 1000)`): the user sees a timeout, and the renderer reports it.
- **Orders** (`/orders`): a list read with JDBC.

`application.properties` turns RUM on for every tab (`mateu.rum.enabled=true`,
`mateu.rum.sample-rate=1`). Tracks master: build the backend first.

## Run

```bash
(cd ../../backend && mvn install -DskipTests)     # once
(cd observability && docker compose up -d)        # Grafana + Loki + Tempo + Prometheus (grafana/otel-lgtm)
./observability/run.sh                            # downloads the OpenTelemetry Java agent once, starts on :8660
```

1. Open http://localhost:8660, check stock, place a few orders, open *Orders*, press *Monthly report*.
2. Grafana: http://localhost:3000 (no login) → *Dashboards › Mateu › Mateu — Real User Monitoring*.
   - Web Vitals, action latency and route loads measured in the browser; click a point to open the
     trace behind it (exemplars).
   - Browser vs server per action: the gap is network and rendering.
   - The `client-error` line of the timeout, from Loki: open it and follow `trace_id` to Tempo — the
     trace shows the server still busy with the request the browser gave up on.
3. Explore › Tempo, `{ name =~ "mateu.rum.*" }`: one click is `mateu.rum placeOrder /desk` (the user's
   wait, click to paint) → `POST /mateu/v3/sync/**` → `mateu placeOrder /desk` → `POST` /inventory/reserve →
   the inventory's server span → `UPDATE`/`INSERT` on the database.

Stop: `Ctrl-C`, then `docker compose down` in `observability/`.

The dashboard is `observability/grafana/dashboards/mateu-rum.json`; it works on any Prometheus or
Mimir with exemplar storage, plus Loki and Tempo with the datasource uids `prometheus`, `loki` and
`tempo`. The docs page *Real User Monitoring* explains the setup per backend and the Datadog
equivalent.
