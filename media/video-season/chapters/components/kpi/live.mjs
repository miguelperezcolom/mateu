// C58 KPI — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → KPIs, stats &
// meters: the first row of its YAML panel, then the row of stats under it.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/kpis';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('row', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Stat', 'mateu-stat')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('Stat', 'mateu-stat')).nth(0), page.locator(mt('Stat', 'mateu-stat')).nth(2)], { dur: 1.0, pad: 110, zmax: 1.9 });
    await s.moveTo(page.locator(mt('Stat', 'mateu-stat')).nth(0).getByText('87%', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('Stat', 'mateu-stat')).nth(1).getByText('€ 142', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('Stat', 'mateu-stat')).nth(2).getByText('€ 124', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'row', c.base + ROUTE);

  await c.shot('beside', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Stat', 'mateu-stat')).nth(0), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('Stat', 'mateu-stat')).nth(0), page.locator(mt('Stat', 'mateu-stat')).nth(5)], { dur: 1.0, pad: 80, zmax: 1.7 });
    await s.moveTo(page.locator(mt('Stat', 'mateu-stat')).nth(1).getByText('€ 142', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, -0.3);
    await s.moveTo(page.locator(mt('Stat', 'mateu-stat')).nth(3).getByText('184,320').filter({ visible: true }).first(), 1.0);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'beside', c.base + ROUTE);
}
