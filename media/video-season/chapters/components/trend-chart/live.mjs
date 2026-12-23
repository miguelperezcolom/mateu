// C74 Trend chart — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → Charts, trends,
// funnels & heatmaps: the two trends of its YAML panel, then the one built in Java, with its labels.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/charts';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

// a point inside something drawn on a canvas, from its top left corner
const at = async (box, dx, dy) => { const b = await box.boundingBox(); return { x: b.x + dx, y: b.y + dy }; };

export async function run(c) {
  await c.shot('two', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('TrendChart', 'mateu-trend-chart')).nth(0), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('TrendChart', 'mateu-trend-chart')).nth(0), page.locator(mt('TrendChart', 'mateu-trend-chart')).nth(1)], { dur: 1.0, pad: 70, zmax: 1.7 });
    await s.moveTo(page.locator(mt('TrendChart', 'mateu-trend-chart')).nth(0).getByText('Daily visitors (14 days)', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.moveTo(await at(page.locator(mt('TrendChart', 'mateu-trend-chart')).nth(0), 295, 35), 1.0);
    await s.untilCue(1, -0.4);
    await s.moveTo(await at(page.locator(mt('TrendChart', 'mateu-trend-chart')).nth(1), 60, 45), 1.0);
    await s.hold(0.2);
    await s.moveTo(await at(page.locator(mt('TrendChart', 'mateu-trend-chart')).nth(1), 300, 100), 1.2);
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'two', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('TrendChart', 'mateu-trend-chart')).nth(2), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('TrendChart', 'mateu-trend-chart')).nth(2), { dur: 1.0, pad: 100, zmax: 1.9 });
    await s.moveTo(page.locator(mt('TrendChart', 'mateu-trend-chart')).nth(2).getByText('W1', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('TrendChart', 'mateu-trend-chart')).nth(2).getByText('W7', { exact: true }).filter({ visible: true }).first(), 1.2);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
