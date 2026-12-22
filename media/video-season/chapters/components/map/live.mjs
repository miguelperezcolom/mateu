// C79 Map — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → Map: the museums of its YAML panel, zooming in,
// then the Java one, pressing the Louvre (it only returns a message). The tiles are OpenStreetMap: filming needs a connection.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/map';
const t = (page, text) => page.getByText(text, { exact: true }).first();

// a point inside something drawn on a canvas, from its top left corner
const at = async (box, dx, dy) => { const b = await box.boundingBox(); return { x: b.x + dx, y: b.y + dy }; };

export async function run(c) {
  await c.shot('museums', c.open(ROUTE, 'canvas'), async (s, page) => {
    await scrollNow(page, page.locator('mateu-map').nth(0), 250);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator('mateu-map').nth(0), { dur: 1.0, pad: 50, zmax: 1.3 });
    await s.moveTo(await at(page.locator('mateu-map').nth(0), 545, 127), 0.9);
    await s.hold(0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(await at(page.locator('mateu-map').nth(0), 477, 315), 0.9);
    await s.hold(1.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'museums', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'canvas'), async (s, page) => {
    await scrollNow(page, page.locator('mateu-map').nth(1), 440);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(await at(page.locator('mateu-map').nth(1), 344, 166), 0.9);
    await s.untilCue(1, 0.2);
    await s.click(await at(page.locator('mateu-map').nth(1), 344, 166));
    await page.getByText(/35,000 works on display/).first().waitFor({ timeout: 5000 });
    await s.hold(2.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
