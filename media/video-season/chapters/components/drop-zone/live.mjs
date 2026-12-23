// C102 Drop zone — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Listings & data → DropZone: the paintings of its Java panel, dragging one to a crate,
// then ticking two and dragging both to the other one (what each crate has is state of this view).
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/listings-and-data/drop-zone';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

// a point inside something drawn on a canvas, from its top left corner
const at = async (box, dx, dy) => { const b = await box.boundingBox(); return { x: b.x + dx, y: b.y + dy }; };

// where a row is picked up: Vaadin's grid drags the whole row; Primer only the row's draggable cell (GAPS.md)
const grip = async (page, title) => {
  const handle = page.locator('tr').filter({ hasText: title }).locator('[draggable=true]').first();
  return (await handle.count()) ? handle : page.getByText(title, { exact: true }).filter({ visible: true }).first();
};

export async function run(c) {
  await c.shot('one', c.open(ROUTE, 'text=The Starry Night'), async (s, page) => {
    await scrollNow(page, page.locator(mt('DropZone', 'mateu-drop-zone')).nth(0), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(await grip(page, 'The Starry Night'), 0.9);
    await s.hold(0.2);
    await s.untilCue(1, -0.4);
    await s.drag(await at(page.locator(mt('DropZone', 'mateu-drop-zone')).nth(0), 100, 60), { dur: 1.4 });
    await page.getByText(/packed in crate A/).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'one', c.base + ROUTE);

  await c.shot('several', c.open(ROUTE, 'text=The Starry Night'), async (s, page) => {
    await scrollNow(page, page.locator(mt('DropZone', 'mateu-drop-zone')).nth(0), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    // the listing's row checkboxes (0 is "select all"): Vaadin's grid draws vaadin-checkbox, the others a checkbox role
    const boxes = (await page.locator('vaadin-grid').count()) ? page.locator('vaadin-grid vaadin-checkbox') : page.getByRole('checkbox');
    await s.click(boxes.nth(1));
    await s.hold(0.3);
    await s.click(boxes.nth(2));
    await s.hold(0.4);
    await s.untilCue(1, -0.4);
    await s.moveTo(await grip(page, 'The Starry Night'), 0.7);
    await s.drag(await at(page.locator(mt('DropZone', 'mateu-drop-zone')).nth(1), 100, 60), { dur: 1.4 });
    await page.getByText(/packed in crate B/).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'several', c.base + ROUTE);
}
