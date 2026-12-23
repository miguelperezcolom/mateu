// C100 Task queue — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Listings & data → TaskQueue: the visits of its YAML panel, then the Java queue,
// picking a card (it only returns a message; the card in use is state of this view).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/listings-and-data/task-queue';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('queue', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('TaskQueue', 'mateu-task-queue')).nth(0), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator(mt('TaskQueue', 'mateu-task-queue')).nth(0), page.locator(mt('TaskQueue', 'mateu-task-queue')).nth(0), 700), { dur: 1.0, pad: 60, zmax: 1.6 });
    await s.moveTo(page.locator(mt('TaskQueue', 'mateu-task-queue')).nth(0).getByText('School group · 28 pupils', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.moveTo(page.locator(mt('TaskQueue', 'mateu-task-queue')).nth(0).getByText('guided', { exact: true }).filter({ visible: true }).first(), 0.7);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('TaskQueue', 'mateu-task-queue')).nth(0).getByText('Press visit', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'queue', c.base + ROUTE);

  await c.shot('pick', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('TaskQueue', 'mateu-task-queue')).nth(1), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('TaskQueue', 'mateu-task-queue')).nth(1).getByText('Condition report', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, -0.1);
    await s.click(page.locator(mt('TaskQueue', 'mateu-task-queue')).nth(1).getByText('Reframe', { exact: true }).filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/Loaded task w3/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'pick', c.base + ROUTE);
}
