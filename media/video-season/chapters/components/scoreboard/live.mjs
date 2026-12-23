// C62 Scoreboard — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → KPIs, stats &
// meters: the scoreboard of its YAML panel, then the one built in Java.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/kpis';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('band', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Scoreboard', '.mateu-scoreboard')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Scoreboard', '.mateu-scoreboard')).nth(0), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('MetricCard', '.mateu-metric-card')).nth(0).getByText('42', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.moveTo(page.locator(mt('MetricCard', '.mateu-metric-card')).nth(1).getByText('38', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.moveTo(page.locator(mt('MetricCard', '.mateu-metric-card')).nth(2).getByText(/^\s*196\b/).filter({ visible: true }).first(), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('MetricCard', '.mateu-metric-card')).nth(3).getByText('2', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'band', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Scoreboard', '.mateu-scoreboard')).nth(1), 400);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Scoreboard', '.mateu-scoreboard')).nth(1), { dur: 1.0, pad: 130, zmax: 1.9 });
    await s.moveTo(page.locator(mt('MetricCard', '.mateu-metric-card')).nth(4).getByText('42', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.moveTo(page.locator(mt('MetricCard', '.mateu-metric-card')).nth(5).getByText(/^\s*196\b/).filter({ visible: true }).first(), 0.8);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
