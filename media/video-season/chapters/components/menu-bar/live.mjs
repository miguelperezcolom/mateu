// C87 Menu bar — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Actions & navigation → MenuBar, ContextMenu & Directory:
// the menu bar of its YAML panel, with its two menus open, then going to the calendar from it.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/actions-and-navigation/menus';
const t = (page, text) => page.getByText(text, { exact: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('bar', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator('vaadin-menu-bar').nth(1), 360);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator('vaadin-menu-bar').nth(1), page.locator('vaadin-menu-bar').nth(1), 420), { dur: 1.0, pad: 170, zmax: 1.7 });
    await s.click(page.locator('vaadin-menu-bar').nth(1).locator('vaadin-menu-bar-button').nth(0));
    await s.hold(0.5);
    await s.moveTo(page.locator('vaadin-menu-bar-item').filter({ hasText: /^\s*Map\s*$/ }).last(), 0.7);
    await s.hold(0.7);
    await s.untilCue(1, -0.4);
    await s.press('Escape');
    await s.click(page.locator('vaadin-menu-bar').nth(1).locator('vaadin-menu-bar-button').nth(1));
    await s.hold(0.4);
    await s.moveTo(page.locator('vaadin-menu-bar-item').filter({ hasText: /^\s*Drawers\s*$/ }).last(), 0.7);
    await s.hold(1.3);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'bar', c.base + ROUTE);

  await c.shot('go', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator('vaadin-menu-bar').nth(1), 360);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.locator('vaadin-menu-bar').nth(1).locator('vaadin-menu-bar-button').nth(0));
    await s.hold(0.4);
    await s.click(page.locator('vaadin-menu-bar-item').filter({ hasText: /^\s*Calendar\s*$/ }).last());
    await page.locator('mateu-calendar').first().waitFor({ timeout: 15000 });
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'go', c.base + ROUTE);
}
