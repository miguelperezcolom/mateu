// C50 Popover — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Card, Details, Tooltip &
// Popover: the two popovers of its YAML panel, one opened by a click and one by the mouse, then the Java one.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/card';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('click', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByRole('button', { name: 'Opening hours' }).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.getByRole('button', { name: 'Opening hours' }).nth(0), page.getByRole('button', { name: 'Opening hours' }).nth(0), 520), { dur: 1.0, pad: 170, zmax: 1.7 });
    await s.moveTo(page.getByRole('button', { name: 'Opening hours' }).nth(0), 0.9);
    await s.untilCue(1, -0.3);
    await s.click(page.getByRole('button', { name: 'Opening hours' }).nth(0));
    await page.getByText('Reception — 24 h', { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(0.6);
    await s.moveTo(t(page, 'Restaurant — 13:00 to 23:00'), 0.7);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'click', c.base + ROUTE);

  await c.shot('hover', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByRole('button', { name: 'Opening hours' }).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.getByRole('button', { name: 'Opening hours' }).nth(0), page.getByRole('button', { name: 'Opening hours' }).nth(0), 520), { dur: 1.0, pad: 170, zmax: 1.7 });
    await s.moveTo(t(page, 'Hover me'), 1.1);
    // the hover delay runs on the page's paused clock: film on until it opens
    await s.hold(0.9);
    await page.getByText('A popover opened on hover.', { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(1.1);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'hover', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByRole('button', { name: 'Opening hours' }).nth(1), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.getByRole('button', { name: 'Opening hours' }).nth(1), page.getByRole('button', { name: 'Opening hours' }).nth(1), 520), { dur: 1.0, pad: 170, zmax: 1.7 });
    await s.moveTo(page.getByRole('button', { name: 'Opening hours' }).nth(1), 0.9);
    await s.hold(0.2);
    await s.click(page.getByRole('button', { name: 'Opening hours' }).nth(1));
    await page.getByText('Reception 24 h · Restaurant 13:00–23:00', { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(2.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
