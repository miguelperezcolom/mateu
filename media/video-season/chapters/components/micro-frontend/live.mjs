// C114 Micro frontend — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Composition & plumbing → MicroFrontend: the page of its YAML panel, then the same page
// with its header and without it in the Java panel.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/composition/micro-frontend';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('compact', c.open(ROUTE, 'text=In YAML — chrome COMPACT'), async (s, page) => {
    await scrollNow(page, page.getByText('84 works from 31 lenders, in rooms 12 to 16.', { exact: true }).nth(0), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.getByText('84 works from 31 lenders, in rooms 12 to 16.', { exact: true }).nth(0), page.getByText('Monet', { exact: true }).nth(0), 340), { dur: 1.0, pad: 150, zmax: 1.7 });
    await s.moveTo(page.getByText('84 works from 31 lenders, in rooms 12 to 16.', { exact: true }).nth(0), 0.9);
    await s.hold(0.6);
    await s.moveTo(page.getByText('Renoir', { exact: true }).nth(0), 0.8);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'compact', c.base + ROUTE);

  await c.shot('chromes', c.open(ROUTE, 'text=In YAML — chrome COMPACT'), async (s, page) => {
    await scrollNow(page, page.getByText('Impressionism', { exact: true }).filter({ visible: true }).first(), 250);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.getByText('Impressionism', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.6);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.getByText('84 works from 31 lenders, in rooms 12 to 16.', { exact: true }).nth(2), 1.1);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'chromes', c.base + ROUTE);
}
