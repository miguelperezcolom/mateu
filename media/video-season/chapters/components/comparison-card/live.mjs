// C63 Comparison card — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → KPIs, stats &
// meters: the comparison of its YAML panel, then the one built in Java.
import { VIEW, scrollNow, setOrigin, mt, word } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/kpis';
const t = (page, text) => page.getByText(word(text)).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('two', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ComparisonCard', 'mateu-comparison-card')).nth(0), 360);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('ComparisonCard', 'mateu-comparison-card')).nth(0), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('ComparisonCard', 'mateu-comparison-card')).nth(0).getByText(word('€ 108')).filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.moveTo(page.locator(mt('ComparisonCard', 'mateu-comparison-card')).nth(0).getByText(word('€ 124')).filter({ visible: true }).first(), 1.0);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('ComparisonCard', 'mateu-comparison-card')).nth(0), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'two', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ComparisonCard', 'mateu-comparison-card')).nth(1), 400);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('ComparisonCard', 'mateu-comparison-card')).nth(1), { dur: 1.0, pad: 110, zmax: 1.5 });
    await s.moveTo(page.locator(mt('ComparisonCard', 'mateu-comparison-card')).nth(1).getByText(word('€ 131')).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('ComparisonCard', 'mateu-comparison-card')).nth(1).getByText(word('€ 142')).filter({ visible: true }).first(), 1.0);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
