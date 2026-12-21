// C88 Context menu — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Actions & navigation → MenuBar, ContextMenu & Directory:
// the card of its YAML panel, opening its menu, then going to the map from it.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/actions-and-navigation/menus';
const t = (page, text) => page.getByText(text, { exact: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('card', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'The Starry Night'), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(t(page, 'The Starry Night'), t(page, 'Vincent van Gogh, 1889 — click me for a menu'), 620), { dur: 1.0, pad: 130, zmax: 1.6 });
    await s.moveTo(t(page, 'Vincent van Gogh, 1889 — click me for a menu'), 0.9);
    await s.hold(0.3);
    await s.untilCue(1, -0.2);
    await s.click(t(page, 'Vincent van Gogh, 1889 — click me for a menu'));
    await s.hold(0.4);
    await s.moveTo(page.locator('vaadin-context-menu-item').filter({ hasText: 'Open the Map entry' }).last(), 0.7);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'card', c.base + ROUTE);

  await c.shot('go', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'The Starry Night'), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(t(page, 'Vincent van Gogh, 1889 — click me for a menu'));
    await s.hold(0.4);
    await s.click(page.locator('vaadin-context-menu-item').filter({ hasText: 'Open the Map entry' }).last());
    await page.locator('mateu-map').first().waitFor({ timeout: 15000 });
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'go', c.base + ROUTE);
}
