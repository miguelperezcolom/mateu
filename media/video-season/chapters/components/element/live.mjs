// C112 Element — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Composition & plumbing → Element & CustomComponent: the elements of its YAML panel, then
// the Java ones: pressing the raw button (it only returns a message) and the clock of an imported web component.
import { VIEW, scrollNow, setOrigin, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/composition/element';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('raw', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByText('A plain <div>, styled by its attributes.', { exact: true }).filter({ visible: true }).first(), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.getByText('A plain <div>, styled by its attributes.', { exact: true }).filter({ visible: true }).first(), page.getByText('A native <details> element', { exact: true }).filter({ visible: true }).first(), 900), { dur: 1.0, pad: 60, zmax: 1.45 });
    await s.moveTo(page.getByText('A plain <div>, styled by its attributes.', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.getByText('I dream of painting').filter({ visible: true }).first(), 0.8);
    await s.untilCue(2, -0.4);
    await s.click(page.getByText('A native <details> element', { exact: true }).filter({ visible: true }).first());
    await s.hold(0.8);
    // the YAML panel's unregistered CustomComponent: every renderer draws its "not supported" notice
    await s.untilCue(3, -0.4);
    await s.camera(await near(page.getByText('A plain <div>, styled by its attributes.', { exact: true }).filter({ visible: true }).first(), page.getByText(/not supported|Not drawn by this renderer/i).filter({ visible: true }).first(), 1300), { dur: 0.8, pad: 60, zmax: 1.3 });
    await s.moveTo(page.getByText(/not supported|Not drawn by this renderer/i).filter({ visible: true }).first(), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'raw', c.base + ROUTE);

  await c.shot('act', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByText('A raw <button> — click or double-click me', { exact: true }).filter({ visible: true }).first(), 520);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 780 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.getByText('A raw <button> — click or double-click me', { exact: true }).filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/click at x=/).filter({ visible: true }).first()), 'page.getByText(/click at x=/).filter({ visible: true }).first()');
    await s.hold(1.6);
    await s.untilCue(1, -0.3);
    await s.moveTo(page.locator('explorer-museum-clock').first(), 0.9);
    await s.hold(2.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'act', c.base + ROUTE);
}
