// C83 Planning board — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → PlanningBoard: the vans of its YAML panel,
// then the Java board, dragging a booking to another gallery. The board is state of this view: nothing is kept after the visit.
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/planning-board';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

// a point inside something drawn on a canvas, from its top left corner
const at = async (box, dx, dy) => { const b = await box.boundingBox(); return { x: b.x + dx, y: b.y + dy }; };

// a booking block by its accessible name ("<name> · <dates>" on Vaadin, "<name>, <dates>" on the React kits)
const block = (board, name) => board.getByRole('button', { name: new RegExp(`^${name}`) }).first();
// a point in the row of `rowMate` (a block already in that row), straight below/above the centre of `what`
// the drop point: onto the block that is already in the target row (Primer takes a drop on a block, not on the
// empty part of a lane: GAPS.md); Lumo takes it anywhere in the row
const inRowOf = async (what, rowMate) => { const b = await rowMate.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

export async function run(c) {
  await c.shot('vans', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(0), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(0), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(0).getByText('Van 1 · Climate-controlled', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(block(page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(0), 'To the Louvre'), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(block(page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(0), 'Crates for'), 1.0);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'vans', c.base + ROUTE);

  await c.shot('move', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(1), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(1).getByText('Private event', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, -0.1);
    // into the second resource's row (School workshop's), at the same dates
    await s.drag(await inRowOf(block(page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(1), 'Private event'), block(page.locator(mt('PlanningBoard', 'mateu-planning-board')).nth(1), 'School workshop')), { dur: 1.4 });
    await waitOn(s, visible(page.getByText(/Private event moved/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(2.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'move', c.base + ROUTE);
}
