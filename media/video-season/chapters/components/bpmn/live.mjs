// C81 BPMN — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → Bpmn: the process of its YAML panel.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/bpmn';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

// a point inside something drawn on a canvas, from its top left corner
const at = async (box, dx, dy) => { const b = await box.boundingBox(); return { x: b.x + dx, y: b.y + dy }; };

export async function run(c) {
  await c.shot('diagram', c.open(ROUTE, '.djs-container'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Bpmn', 'mateu-bpmn')).nth(0), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator(mt('Bpmn', 'mateu-bpmn')).nth(0), page.locator(mt('Bpmn', 'mateu-bpmn')).nth(0), 330), { dur: 1.0, pad: 60, zmax: 2.2 });
    await s.moveTo(await at(page.locator(mt('Bpmn', 'mateu-bpmn')).nth(0), 56, 70), 0.9);
    await s.hold(0.4);
    await s.moveTo(await at(page.locator(mt('Bpmn', 'mateu-bpmn')).nth(0), 109, 70), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(await at(page.locator(mt('Bpmn', 'mateu-bpmn')).nth(0), 166, 70), 0.8);
    await s.hold(0.5);
    await s.moveTo(await at(page.locator(mt('Bpmn', 'mateu-bpmn')).nth(0), 243, 70), 0.8);
    await s.untilCue(2, -0.3);
    await s.moveTo(await at(page.locator(mt('Bpmn', 'mateu-bpmn')).nth(0), 166, 130), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'diagram', c.base + ROUTE);
}
