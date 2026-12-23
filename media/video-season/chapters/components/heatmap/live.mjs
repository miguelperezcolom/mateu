// C76 Heatmap — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → Charts, trends,
// funnels & heatmaps: the school groups of October in its YAML panel, then the four weeks built in Java.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/charts';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

// a point inside something drawn on a canvas, from its top left corner
const at = async (box, dx, dy) => { const b = await box.boundingBox(); return { x: b.x + dx, y: b.y + dy }; };

export async function run(c) {
  await c.shot('month', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Heatmap', 'mateu-heatmap')).nth(0), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator(mt('Heatmap', 'mateu-heatmap')).nth(0), page.locator(mt('Heatmap', 'mateu-heatmap')).nth(0), 200), { dur: 1.0, pad: 110, zmax: 2.2 });
    await s.moveTo(await at(page.locator(mt('Heatmap', 'mateu-heatmap')).nth(0), 57, 21), 0.9);
    await s.hold(0.4);
    await s.moveTo(await at(page.locator(mt('Heatmap', 'mateu-heatmap')).nth(0), 6, 75), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(await at(page.locator(mt('Heatmap', 'mateu-heatmap')).nth(0), 32, 116), 0.8);
    await s.moveTo(await at(page.locator(mt('Heatmap', 'mateu-heatmap')).nth(0), 92, 116), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'month', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Heatmap', 'mateu-heatmap')).nth(1), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator(mt('Heatmap', 'mateu-heatmap')).nth(1), page.locator(mt('Heatmap', 'mateu-heatmap')).nth(1), 200), { dur: 1.0, pad: 110, zmax: 2.2 });
    await s.moveTo(await at(page.locator(mt('Heatmap', 'mateu-heatmap')).nth(1), 6, 62), 0.9);
    await s.hold(0.3);
    await s.moveTo(await at(page.locator(mt('Heatmap', 'mateu-heatmap')).nth(1), 110, 35), 1.2);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
