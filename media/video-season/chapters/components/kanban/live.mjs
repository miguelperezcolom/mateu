// C82 Kanban — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → Kanban: the loans of its YAML panel, then the Java board,
// dragging a card to another column. The board is state of this view: nothing is kept after the visit.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/kanban';
const t = (page, text) => page.getByText(text, { exact: true }).first();

// a point inside something drawn on a canvas, from its top left corner
const at = async (box, dx, dy) => { const b = await box.boundingBox(); return { x: b.x + dx, y: b.y + dy }; };

export async function run(c) {
  await c.shot('loans', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Kanban', 'mateu-kanban')).nth(0), 280);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Kanban', 'mateu-kanban')).nth(0), { dur: 1.0, pad: 50, zmax: 1.35 });
    await s.moveTo(page.locator(mt('Kanban', 'mateu-kanban')).nth(0).getByText('Loan requested', { exact: true }).first(), 0.9);
    await s.hold(0.4);
    await s.moveTo(page.locator(mt('Kanban', 'mateu-kanban')).nth(0).getByText('Las Meninas', { exact: true }).first(), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('Kanban', 'mateu-kanban')).nth(0).getByText('fragile', { exact: true }).first(), 1.0);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'loans', c.base + ROUTE);

  await c.shot('move', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Kanban', 'mateu-kanban')).nth(1), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('Kanban', 'mateu-kanban')).nth(1).getByText('Reframe', { exact: true }).first(), 0.9);
    await s.untilCue(1, -0.1);
    await s.drag(await at(page.locator(mt('Kanban', 'mateu-kanban')).nth(1).locator('.column').nth(1), 120, 210), { dur: 1.4 });
    await page.getByText(/Reframe → doing/).first().waitFor({ timeout: 5000 });
    await s.hold(2.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'move', c.base + ROUTE);
}
