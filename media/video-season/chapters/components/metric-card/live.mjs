// C61 Metric card — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → KPIs, stats &
// meters: the metric cards of its YAML panel, then the Java ones, pressing Arrivals (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/kpis';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('cards', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('MetricCard', '.mateu-metric-card')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('MetricCard', '.mateu-metric-card')).nth(0), page.locator(mt('MetricCard', '.mateu-metric-card')).nth(3)], { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('MetricCard', '.mateu-metric-card')).nth(0).getByText('42', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('MetricCard', '.mateu-metric-card')).nth(0).getByText('+6 vs yesterday').filter({ visible: true }).first(), 0.7);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('MetricCard', '.mateu-metric-card')).nth(3).getByText('2', { exact: true }).filter({ visible: true }).first(), 1.0);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('MetricCard', '.mateu-metric-card')).nth(3).getByText('Both about noise', { exact: true }).filter({ visible: true }).first(), 0.7);
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'cards', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('MetricCard', '.mateu-metric-card')).nth(4), 500);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 720 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('MetricCard', '.mateu-metric-card')).nth(4).getByText('42', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, 0.6);
    await s.click(page.locator(mt('MetricCard', '.mateu-metric-card')).nth(4).getByText('42', { exact: true }).filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/42 arrivals today/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(3.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
