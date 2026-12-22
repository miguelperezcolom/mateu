// C86 Button group — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Actions & navigation → Button, ButtonGroup & split buttons:
// the two groups of its YAML panel, opened, then the Java ones, choosing one (it only returns a message).
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/actions-and-navigation/button';
const t = (page, text) => page.getByText(text, { exact: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('groups', c.open(ROUTE, 'text=Styles, colours'), async (s, page) => {
    await scrollNow(page, page.locator('vaadin-menu-bar').nth(1), 360);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator('vaadin-menu-bar').nth(1), page.locator('vaadin-menu-bar').nth(1), 420), { dur: 1.0, pad: 170, zmax: 1.7 });
    await s.click(page.locator('vaadin-menu-bar').nth(1).locator('vaadin-menu-bar-button').nth(1));
    await s.hold(0.5);
    await s.moveTo(page.locator('vaadin-menu-bar-item').filter({ hasText: 'Save as draft' }).last(), 0.6);
    await s.hold(0.8);
    await s.untilCue(1, -0.4);
    await s.press('Escape');
    await s.click(page.locator('vaadin-menu-bar').nth(2).locator('vaadin-menu-bar-button').nth(0));
    await s.hold(0.4);
    await s.moveTo(page.locator('vaadin-menu-bar-item').filter({ hasText: 'Excel' }).last(), 0.7);
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'groups', c.base + ROUTE);

  await c.shot('press', c.open(ROUTE, 'text=Styles, colours'), async (s, page) => {
    await scrollNow(page, page.locator('vaadin-menu-bar').nth(3), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.locator('vaadin-menu-bar').nth(3).locator('vaadin-menu-bar-button').nth(1));
    await s.hold(0.5);
    await s.untilCue(1, 0.0);
    await s.click(page.locator('vaadin-menu-bar-item').filter({ hasText: 'Save as draft' }).last());
    await page.getByText(/Saved as a draft/).first().waitFor({ timeout: 5000 });
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'press', c.base + ROUTE);
}
