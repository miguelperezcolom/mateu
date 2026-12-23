// C110 Component reference — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Composition & plumbing → Partial & ComponentRef: the ticket prices of its YAML panel
// and a name that does not exist, then the Java panel.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/composition/partial';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('prices', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByText('Adult € 18 · Student € 9 · Under 18 free', { exact: true }).nth(0), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.getByText('Tickets', { exact: true }).nth(0), page.getByText('Members enter free, any day', { exact: true }).nth(0), 560), { dur: 1.0, pad: 110, zmax: 1.7 });
    await s.moveTo(page.getByText('Adult € 18 · Student € 9 · Under 18 free', { exact: true }).nth(0), 0.9);
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'prices', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByText('Adult € 18 · Student € 9 · Under 18 free', { exact: true }).nth(1), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.getByText('Tickets', { exact: true }).nth(1), page.getByText('Members enter free, any day', { exact: true }).nth(1)], { dur: 1.0, pad: 130, zmax: 1.7 });
    await s.moveTo(page.getByText('Adult € 18 · Student € 9 · Under 18 free', { exact: true }).nth(1), 0.9);
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
