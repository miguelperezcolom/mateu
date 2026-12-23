// C113 Embedded view — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Composition & plumbing → EmbeddedView & FutureComponent: the islands of its Java panel,
// pressing Arrive on the counter,
// then pressing the button of the shop.
import { VIEW, scrollNow, setOrigin, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/composition/embedded-view';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('counter', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.getByText('Visitor counter', { exact: true }).filter({ visible: true }).first(), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.getByText('Visitor counter', { exact: true }).filter({ visible: true }).first(), page.getByRole('button', { name: 'Arrive', exact: true }).first(), 520), { dur: 1.0, pad: 80, zmax: 1.6 });
    await s.moveTo(page.getByText('Visitor counter', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.6);
    await s.untilCue(1, -0.3);
    await s.click(page.getByRole('button', { name: 'Arrive', exact: true }).first());
    await page.getByText('113', { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(2.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'counter', c.base + ROUTE);

  await c.shot('shop', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.getByText(/^\s*Gift shop — postcards sold: \d+\s*$/).filter({ visible: true }).nth(0), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.getByRole('button', { name: 'Sell one', exact: true }).nth(0));
    await waitOn(s, visible(page.getByText(/^\s*Gift shop — postcards sold: 41\s*$/)), 'the counter at 41');   // filmed: the clock runs per frame
    await s.hold(1.0);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.getByText(/^\s*Gift shop — postcards sold: \d+\s*$/).filter({ visible: true }).nth(1), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'shop', c.base + ROUTE);
}
