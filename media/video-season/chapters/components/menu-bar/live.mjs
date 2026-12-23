// C87 Menu bar — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Actions & navigation → MenuBar, ContextMenu & Directory:
// the menu bar of its YAML panel, with its two menus open, then going to the calendar from it.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/actions-and-navigation/menus';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// the YAML panel's menu bar (Collections · Overlays · Home), its top-level menus and an entry of the open
// menu: by type, text and role, so every renderer is filmed alike (the shell's own menu bar is never it)
const bar = (page) => page.locator(mt('MenuBar', 'vaadin-menu-bar')).filter({ hasText: 'Overlays' }).filter({ hasText: 'Collections' }).first();
const menu = (page, label) => bar(page).getByText(label, { exact: true }).filter({ visible: true }).first();
const entry = (page, label) => page.getByRole('menuitem', { name: label, exact: true }).last();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('bar', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, bar(page), 360);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(bar(page), bar(page), 420), { dur: 1.0, pad: 170, zmax: 1.7 });
    await s.click(menu(page, 'Collections'));
    await s.hold(0.5);
    await s.moveTo(entry(page, 'Map'), 0.7);
    await s.hold(0.7);
    await s.untilCue(1, -0.4);
    await s.press('Escape');
    await s.click(menu(page, 'Overlays'));
    await s.hold(0.4);
    await s.moveTo(entry(page, 'Drawers'), 0.7);
    await s.hold(1.3);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'bar', c.base + ROUTE);

  await c.shot('go', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, bar(page), 360);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(menu(page, 'Collections'));
    await s.hold(0.4);
    await s.click(entry(page, 'Calendar'));
    await page.locator(mt('Calendar', 'mateu-calendar')).first().waitFor({ timeout: 15000 });
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'go', c.base + ROUTE);
}
