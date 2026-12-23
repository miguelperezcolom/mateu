// C118 State — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Composition & plumbing → State, Data, AppState & AppData: the four buttons of its Java
// panel, each one changing its line.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/composition/state';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('mine', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.getByText(/^state\.visitors = /).filter({ visible: true }).first(), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.getByText(/^state\.visitors = /).filter({ visible: true }).first(), t(page, 'Return State'), 760), { dur: 1.0, pad: 80, zmax: 1.55 });
    await s.moveTo(page.getByText(/^state\.visitors = /).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, -0.4);
    await s.click(t(page, 'Return State'));
    await page.getByText('state.visitors = 1', { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(0.8);
    await s.untilCue(2, -0.3);
    await s.click(t(page, 'Return Data'));
    await page.getByText(/data.lastUpdate = \d/).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'mine', c.base + ROUTE);

  await c.shot('app', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.getByText(/^state\.visitors = /).filter({ visible: true }).first(), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.getByText(/^state\.visitors = /).filter({ visible: true }).first(), t(page, 'Return State'), 760), { dur: 1.0, pad: 80, zmax: 1.55 });
    await s.click(t(page, 'Return AppState'));
    await page.getByText('appState.language = es', { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(1.0);
    await s.untilCue(1, -0.3);
    await s.click(t(page, 'Return AppData'));
    await page.getByText('appData.museum = Rijksmuseum, Amsterdam', { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'app', c.base + ROUTE);
}
