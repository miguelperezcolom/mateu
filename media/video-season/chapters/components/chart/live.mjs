// C73 Chart — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → Charts, trends,
// funnels & heatmaps: the four charts of its YAML panel, with the mouse over a bar, and hiding a series from the legend.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/charts';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

// a point inside something drawn on a canvas, from its top left corner
const at = async (box, dx, dy) => { const b = await box.boundingBox(); return { x: b.x + dx, y: b.y + dy }; };

export async function run(c) {
  await c.shot('bars', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Chart', 'mateu-chart')).nth(0), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Chart', 'mateu-chart')).nth(0), { dur: 1.0, pad: 60, zmax: 2.0 });
    await s.moveTo(await at(page.locator(mt('Chart', 'mateu-chart')).nth(0), 262, 130), 0.9);
    await s.hold(1.2);
    await s.untilCue(1, -0.3);
    await s.click(await at(page.locator(mt('Chart', 'mateu-chart')).nth(0), 205, 12));
    await s.hold(2.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'bars', c.base + ROUTE);

  await c.shot('types', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Chart', 'mateu-chart')).nth(0), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('Chart', 'mateu-chart')).nth(0), page.locator(mt('Chart', 'mateu-chart')).nth(3)], { dur: 1.0, pad: 30, zmax: 1.3 });
    await s.moveTo(await at(page.locator(mt('Chart', 'mateu-chart')).nth(1), 290, 95), 0.9);
    await s.hold(0.5);
    await s.untilCue(1, -0.4);
    await s.moveTo(await at(page.locator(mt('Chart', 'mateu-chart')).nth(2), 225, 145), 1.0);
    await s.hold(0.8);
    await s.moveTo(await at(page.locator(mt('Chart', 'mateu-chart')).nth(3), 170, 115), 1.0);
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'types', c.base + ROUTE);
}
