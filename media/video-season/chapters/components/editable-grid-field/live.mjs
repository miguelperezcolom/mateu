// C12 Editable grid field — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Behaviour → Forms →
// Editable grid fields. Recalculate is not pressed. Cells are found inside the Lines field by their role.
import { VIEW, waitOn, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/editable-grid-field';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Editable grid fields'), async (s, page) => {
    const lines = page.getByRole('group', { name: 'Lines' }).first();
    const qty = lines.getByRole('spinbutton').nth(0);              // Consulting's quantity (the first number cell)
    const addRow = page.getByRole('button', { name: 'Add row' }).first();
    const rows = () => lines.getByRole('button', { name: 'Remove row' }).count();
    await scrollNow(page, page.getByText('Quote lines', { exact: true }), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 0.2);
    await s.camera(lines, { dur: 1.0, pad: 60, zmax: 1.5 });
    await s.untilCue(1, -0.6);
    await s.click(qty, { dur: 0.7 });
    await s.press('ControlOrMeta+A');
    await s.type('3');
    await waitOn(s, async () => (await qty.inputValue()) === '3', 'Consulting × 3');
    await s.untilCue(2, -0.6);
    const before = await rows();
    await s.click(addRow, { dur: 0.7 });
    await waitOn(s, async () => (await rows()) === before + 1, 'a row added');
    await s.camera(lines, { dur: 0.6, pad: 60, zmax: 1.5 });
    await s.untilCue(3, -0.4);
    await s.moveTo(page.getByRole('button', { name: 'Move up' }).first(), 0.7);
    await s.hold(0.4);
    await s.moveTo(page.getByRole('button', { name: 'Move down' }).first(), 0.5);
    await s.hold(0.4);
    await s.moveTo(lines.getByRole('button', { name: 'Remove row' }).first(), 0.7);
    await s.hold(1.0);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
