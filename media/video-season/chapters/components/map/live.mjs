// C79 Map — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → Map: the museums of its YAML panel, zooming in,
// then the Java one, pressing the Louvre (it only returns a message). The tiles are OpenStreetMap: filming needs a connection.
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/map';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

// a point inside something drawn on a canvas, from its top left corner
const at = async (box, dx, dy) => { const b = await box.boundingBox(); return { x: b.x + dx, y: b.y + dy }; };
// OpenLayers times a canvas benchmark (a loop until performance.now() has moved 50 ms) on the first pointer
// move over a map: on the paused filming clock it would never end. Off camera, with the clock still running,
// one hover gets it done.
const openWarm = (open) => async (page) => { await open(page); const m = page.locator(mt('Map', 'mateu-map')).first(); await m.scrollIntoViewIfNeeded(); await m.hover(); await page.mouse.move(5, 5); };

// a marker: by its accessible name where the renderer draws markers as elements (the React kits), else at its
// point on the canvas (OpenLayers on Vaadin), measured on the Lumo map
const marker = async (m, name, dx, dy) => {
  const el = m.getByLabel(name, { exact: true });
  return (await el.count()) ? el.first() : at(m, dx, dy);
};

export async function run(c) {
  await c.shot('museums', openWarm(c.open(ROUTE, 'canvas')), async (s, page) => {
    await scrollNow(page, page.locator(mt('Map', 'mateu-map')).nth(0), 250);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Map', 'mateu-map')).nth(0), { dur: 1.0, pad: 50, zmax: 1.3 });
    await s.moveTo(await marker(page.locator(mt('Map', 'mateu-map')).nth(0), 'Museo del Prado', 545, 127), 0.9);
    await s.hold(0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(await marker(page.locator(mt('Map', 'mateu-map')).nth(0), 'Museo Reina Sofía', 477, 315), 0.9);
    await s.hold(1.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'museums', c.base + ROUTE);

  await c.shot('action', openWarm(c.open(ROUTE, 'canvas')), async (s, page) => {
    await scrollNow(page, page.locator(mt('Map', 'mateu-map')).nth(1), 440);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(await marker(page.locator(mt('Map', 'mateu-map')).nth(1), 'Louvre', 344, 166), 0.9);
    await s.untilCue(1, 0.2);
    await s.click(await marker(page.locator(mt('Map', 'mateu-map')).nth(1), 'Louvre', 344, 166));
    // OpenLayers waits a moment (a timer on the paused clock) to tell a single click from a double one
    await s.hold(0.6);
    await waitOn(s, visible(page.getByText(/35,000 works on display/).filter({ visible: true })), 'the message /35,000 works on display/');   // filmed: the page clock runs only per frame
    await s.hold(2.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
