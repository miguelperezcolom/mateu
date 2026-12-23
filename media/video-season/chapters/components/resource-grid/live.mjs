// C101 Resource grid — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Listings & data → ResourceGrid: the four rooms of its Java panel, then picking one
// (the pick is state of this view, nothing is booked).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/listings-and-data/resource-grid';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('rooms', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ResourceGrid', 'mateu-resource-grid')).nth(0), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('ResourceGrid', 'mateu-resource-grid')).nth(0), { dur: 1.0, pad: 60, zmax: 1.6 });
    await s.moveTo(page.locator(mt('ResourceGrid', 'mateu-resource-grid')).nth(0).getByText('Auditorium', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('ResourceGrid', 'mateu-resource-grid')).nth(0).getByText('Cleaning', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('ResourceGrid', 'mateu-resource-grid')).nth(0).getByText('Board room', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.hold(1.7);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'rooms', c.base + ROUTE);

  await c.shot('pick', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ResourceGrid', 'mateu-resource-grid')).nth(0), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.locator(mt('ResourceGrid', 'mateu-resource-grid')).nth(0).getByText('Seminar room', { exact: true }).filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/Room r2 held/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(2.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'pick', c.base + ROUTE);
}
