// C115 Content slot — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Composition & plumbing → ContentSlot: the slot of its YAML panel. This app has no
// content service, so what is filmed is the fallback, and the slot without one is not there.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/composition/content-slot';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('slot', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByText('The museum is open every day this week, 10:00–18:00.', { exact: true }).filter({ visible: true }).first(), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.getByText('The museum is open every day this week, 10:00–18:00.', { exact: true }).filter({ visible: true }).first(), page.getByText('The museum is open every day this week, 10:00–18:00.', { exact: true }).filter({ visible: true }).first(), 560), { dur: 1.0, pad: 140, zmax: 1.7 });
    await s.moveTo(page.getByText('The museum is open every day this week, 10:00–18:00.', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.6);
    await s.untilCue(1, 0.0);
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'slot', c.base + ROUTE);
}
