// C102 Drop zone — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Listings & data → DropZone: the paintings of its Java panel, dragging one to a crate,
// (what each crate has is state of this view). Dragging several checked rows is not filmed: selecting a row freezes this page (product bug).
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/listings-and-data/drop-zone';
const t = (page, text) => page.getByText(text, { exact: true }).first();

// a point inside something drawn on a canvas, from its top left corner
const at = async (box, dx, dy) => { const b = await box.boundingBox(); return { x: b.x + dx, y: b.y + dy }; };

export async function run(c) {
  await c.shot('one', c.open(ROUTE, 'text=The Starry Night'), async (s, page) => {
    await scrollNow(page, page.locator('mateu-drop-zone').nth(0), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(t(page, 'The Starry Night'), 0.9);
    await s.hold(0.2);
    await s.untilCue(1, -0.4);
    await s.drag(await at(page.locator('mateu-drop-zone').nth(0), 100, 60), { dur: 1.4 });
    await page.getByText(/packed in crate A/).first().waitFor({ timeout: 5000 });
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'one', c.base + ROUTE);
}
