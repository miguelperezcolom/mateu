// F165 Real User Monitoring and one trace per click — what is filmed: demo/demo-observability (PORT=8660, RUM on,
// the OpenTelemetry Java agent) and the grafana/otel-lgtm stack of its observability/ folder (Grafana on :3000).
//
// Before recording: generate a few minutes of traffic OFF camera (click Check stock / Place order / Orders and the
// Monthly report a few times in a normal browser). The recorder pauses the page clock, which would distort the RUM
// timings of the filmed clicks and Grafana's relative ranges, so the dashboard and traces shown are the ones the
// off-camera traffic produced, and every Grafana URL below carries an absolute range computed here (Node's clock
// is real). Grafana in the otel-lgtm image needs no login.
//
//   PORT=8660 RENDERER=lumo ./render.sh features/rum-and-traces en
import { VIEW, waitOn } from '../../../scripts/explorer.mjs';

const GRAFANA = process.env.GRAFANA || 'http://localhost:3000';
const SERVICE = 'mateu-observability-demo';
const range = () => { const to = Date.now(); return { from: to - 15 * 60_000, to }; };

async function tempo(q) {
  const { from, to } = range();
  const url = `${GRAFANA}/api/datasources/proxy/uid/tempo/api/search?q=${encodeURIComponent(q)}&limit=1&start=${Math.floor(from / 1000)}&end=${Math.floor(to / 1000)}`;
  const traces = (await (await fetch(url)).json()).traces ?? [];
  if (!traces.length) throw new Error(`no trace for ${q}: generate traffic off camera first`);
  return traces[0].traceID;
}

const explore = (datasource, query, extra = {}) => {
  const { from, to } = range();
  const panes = { a: { datasource, queries: [{ refId: 'A', datasource: { type: datasource, uid: datasource }, ...query }], range: { from: String(from), to: String(to) }, ...extra } };
  return `${GRAFANA}/explore?schemaVersion=1&orgId=1&panes=${encodeURIComponent(JSON.stringify(panes))}`;
};

export async function run(c) {
  // 1. The clicks: nothing changes in the page; the report times out.
  await c.shot('clicks', c.open('/desk', (p) => p.getByRole('button', { name: 'Check stock' }).isVisible()), async (s, page) => {
    const button = (name) => page.getByRole('button', { name }).first();
    await s.cameraNow('full');
    await s.moveTo(button('Check stock'), 0.8);
    await s.untilCue(1, -0.4);
    await s.click(button('Check stock'), { dur: 0.6 });
    await waitOn(s, async () => (await page.getByText(/units of MUG-001 in stock/).count()) > 0, 'stock answer');
    await s.untilCue(2, -0.4);
    await s.click(button('Place order'), { dur: 0.6 });
    await waitOn(s, async () => (await page.getByText(/Order placed/).count()) > 0, 'order answer');
    await s.untilCue(3, -0.3);
    await s.click(button('Monthly report'), { dur: 0.6 });
    await waitOn(s, async () => (await page.getByText(/taking too long to answer/).count()) > 0, 'the timeout notice');
    await s.hold(1.2);
    await s.park(0.6);
  }, VIEW);

  // 2. The dashboard: vitals → action latency → network vs render → browser vs server → slowest table.
  const { from, to } = range();
  await c.shot('dashboard', c.open(`${GRAFANA}/d/mateu-rum/?orgId=1&from=${from}&to=${to}&kiosk`, 'text=Slowest actions and routes'), async (s, page) => {
    const panel = (title) => page.locator('[data-testid="data-testid Panel header ' + title + '"]').first();
    await s.cameraNow('full');
    await s.untilCue(1, -0.3);
    await s.camera([panel('LCP p75'), panel('Long tasks / min')], { dur: 1.0, pad: 60, zmax: 1.5 });
    await s.untilCue(2, -0.3);
    await s.camera(panel('Network vs render (p75, all actions)'), { dur: 1.0, pad: 260, zmax: 1.4 });
    await s.untilCue(3, -0.3);
    await s.camera(panel('Browser total vs server time (p95, by action)'), { dur: 1.0, pad: 260, zmax: 1.4 });
    await s.untilCue(4, -0.3);
    await s.camera(panel('Slowest actions and routes (p95, browser total)'), { dur: 1.0, pad: 260, zmax: 1.4 });
    await s.hold(1.0);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.6);
  }, VIEW);

  // 3. One click, one trace (a Place order: mateu.rum → POST sync → mateu placeOrder → POST /inventory → UPDATE/INSERT).
  const orderTrace = await tempo('{name="mateu placeOrder /desk"}');
  await c.shot('trace', c.open(explore('tempo', { queryType: 'traceql', query: orderTrace }), 'text=Service & Operation'), async (s, page) => {
    const row = (t) => page.getByText(t, { exact: false }).last();
    await s.cameraNow('full');
    await s.untilCue(1, -0.3);
    await s.camera(row('mateu.rum placeOrder /desk'), { dur: 1.0, pad: 200, zmax: 1.5 });
    await s.untilCue(2, -0.3);
    await s.camera([row('mateu placeOrder /desk'), row('INSERT orders.orders')], { dur: 1.2, pad: 120, zmax: 1.4 });
    await s.untilCue(3, -0.3);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.6);
  }, VIEW);

  // 4. The error the user saw: the client-error line in Loki, then its trace (the server still busy at 2.5 s).
  await c.shot('errors', c.open(explore('loki', { expr: `{service_name="${SERVICE}"} |= "client-error"` }), 'text=client-error'), async (s, page) => {
    await s.cameraNow('full');
    await s.untilCue(1, -0.3);
    const line = page.getByText('client-error', { exact: false }).nth(1);
    await s.click(line, { dur: 0.8 });                       // expands the log details (trace_id among the fields)
    await s.hold(0.6);
    await s.untilCue(2, -0.3);
    const toTrace = page.getByRole('link', { name: /View traces|Tempo|trace/i }).first();
    await s.click(toTrace, { dur: 0.8 });                    // opens the trace in a split pane
    await waitOn(s, async () => (await page.getByText('mateu monthlyReport /desk').count()) > 0, 'the report trace');
    await s.untilCue(3, -0.3);
    await s.camera(page.getByText('mateu monthlyReport /desk').last(), { dur: 1.0, pad: 220, zmax: 1.4 });
    await s.hold(1.0);
    await s.park(0.6);
  }, VIEW);
}
