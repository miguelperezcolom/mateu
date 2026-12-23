// C88 Context menu — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Actions & navigation → MenuBar, ContextMenu & Directory:
// the card of its YAML panel, opening its menu, then going to the map from it.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/actions-and-navigation/menus';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

// OpenLayers times a canvas benchmark (a loop until performance.now() has moved 50 ms) on the first pointer move
// over a map: on the paused filming clock it would never end. Off camera, with the clock still running, the Map
// entry is opened and hovered once, then the page goes to this entry inside the app.
const openWarm = (c) => async (page) => {
  await c.open('/components/visualisation/map', 'canvas')(page);
  const m = page.locator(mt('Map', 'mateu-map')).first(); await m.scrollIntoViewIfNeeded(); await m.hover(); await page.mouse.move(5, 5);
  await page.evaluate((r) => { history.pushState({}, '', r); dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, ROUTE);
  await page.locator('text=In YAML').first().waitFor();
};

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
    await s.moveTo(page.getByRole('menuitem', { name: 'Open the Map entry' }).last(), 0.7);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'card', c.base + ROUTE);

  await c.shot('go', openWarm(c), async (s, page) => {
    await scrollNow(page, t(page, 'The Starry Night'), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(t(page, 'Vincent van Gogh, 1889 — click me for a menu'));
    await s.hold(0.4);
    await s.click(page.getByRole('menuitem', { name: 'Open the Map entry' }).last());
    await page.locator(mt('Map', 'mateu-map')).first().waitFor({ timeout: 15000 });
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'go', c.base + ROUTE);
}
