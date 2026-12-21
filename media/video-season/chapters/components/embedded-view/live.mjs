// C113 Embedded view — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Composition & plumbing → EmbeddedView & FutureComponent: the islands of its Java panel,
// the counter, then pressing the button of the shop. The Arrive button is not pressed:
// after it, the breadcrumb of the host page shows up inside the island (product bug).
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/composition/embedded-view';
const t = (page, text) => page.getByText(text, { exact: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('counter', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.getByText('Visitor counter', { exact: true }).first(), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.getByText('Visitor counter', { exact: true }).first(), page.locator('vaadin-button').filter({ hasText: /^\s*Arrive\s*$/ }).first(), 520), { dur: 1.0, pad: 80, zmax: 1.6 });
    await s.moveTo(page.getByText('Visitor counter', { exact: true }).first(), 0.9);
    await s.hold(0.6);
    await s.untilCue(1, -0.3);
    await s.moveTo(page.locator('vaadin-button').filter({ hasText: /^\s*Arrive\s*$/ }).first(), 0.8);
    await s.hold(2.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'counter', c.base + ROUTE);

  await c.shot('shop', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.locator('div').filter({ hasText: /^Gift shop — postcards sold: \d+$/ }).nth(0), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.locator('vaadin-button').filter({ hasText: /^\s*Sell one\s*$/ }).nth(0));
    await page.locator('div').filter({ hasText: /^Gift shop — postcards sold: 41$/ }).first().waitFor({ timeout: 5000 });
    await s.hold(1.0);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator('div').filter({ hasText: /^Gift shop — postcards sold: \d+$/ }).nth(1), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'shop', c.base + ROUTE);
}
