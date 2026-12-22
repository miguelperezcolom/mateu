// C83 Planning board — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → PlanningBoard: the vans of its YAML panel,
// then the Java board, dragging a booking to another gallery. The board is state of this view: nothing is kept after the visit.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/planning-board';
const t = (page, text) => page.getByText(text, { exact: true }).first();

// a point inside something drawn on a canvas, from its top left corner
const at = async (box, dx, dy) => { const b = await box.boundingBox(); return { x: b.x + dx, y: b.y + dy }; };

export async function run(c) {
  await c.shot('vans', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(0), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(0), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(0).getByText('Van 1 · Climate-controlled', { exact: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(0).locator('.block').nth(0), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(0).locator('.block').nth(2), 1.0);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'vans', c.base + ROUTE);

  await c.shot('move', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(1), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(1).getByText('Private event', { exact: true }).first(), 0.9);
    await s.untilCue(1, -0.1);
    await s.drag(await at(page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(1).locator('.lane').nth(1), 505, 17), { dur: 1.4 });
    await page.getByText(/Private event moved/).first().waitFor({ timeout: 5000 });
    await s.hold(2.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'move', c.base + ROUTE);
}
