// C108 Workflow — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Interactive widgets → FormEditor & Workflow: the process of its YAML panel, then
// looking at one of its steps. The edits stay in the browser.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/interactive-widgets/form-editor';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('steps', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Workflow', 'mateu-workflow')).nth(0), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator(mt('Workflow', 'mateu-workflow')).nth(0), page.locator(mt('Workflow', 'mateu-workflow')).nth(0), 920), { dur: 1.0, pad: 40, zmax: 1.5 });
    await s.moveTo(page.locator(mt('Workflow', 'mateu-workflow')).nth(0).getByText('Curator review').filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('Workflow', 'mateu-workflow')).nth(0).getByText('Build the crate').filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('Workflow', 'mateu-workflow')).nth(0).getByText('Ready to ship').filter({ visible: true }).first(), 0.8);
    await s.hold(0.2);
    await s.moveTo(page.locator(mt('Workflow', 'mateu-workflow')).nth(0).getByText('On loan').filter({ visible: true }).first(), 0.7);
    await s.hold(1.5);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'steps', c.base + ROUTE);

  await c.shot('step', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Workflow', 'mateu-workflow')).nth(0), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.locator(mt('Workflow', 'mateu-workflow')).nth(0).getByText('Build the crate').filter({ visible: true }).first());
    await s.hold(0.6);
    await s.moveTo(page.locator(mt('Workflow', 'mateu-workflow')).nth(0).getByText('Precondition step').filter({ visible: true }).first(), 1.0);
    await s.hold(2.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'step', c.base + ROUTE);
}
