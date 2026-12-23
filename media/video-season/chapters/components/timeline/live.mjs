// C55 Timeline — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Timeline, comments & files:
// the events of its YAML panel, then the Java ones, pressing the declined card (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/activity';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('events', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Timeline', 'mateu-timeline')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator(mt('Timeline', 'mateu-timeline')).nth(0), page.locator(mt('Timeline', 'mateu-timeline')).nth(0), 640), { dur: 1.0, pad: 70, zmax: 1.6 });
    await s.moveTo(page.locator(mt('Timeline', 'mateu-timeline')).nth(0).getByText('Booked online', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('Timeline', 'mateu-timeline')).nth(0).getByText('Deposit paid', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('Timeline', 'mateu-timeline')).nth(0).getByText('Card declined on pre-authorisation', { exact: true }).filter({ visible: true }).first(), 1.0);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'events', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Timeline', 'mateu-timeline')).nth(1), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 720 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('Timeline', 'mateu-timeline')).nth(1).getByText('Card declined on pre-authorisation', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, 0.6);
    await s.click(page.locator(mt('Timeline', 'mateu-timeline')).nth(1).getByText('Card declined on pre-authorisation', { exact: true }).filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/Bank answer: 51/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(3.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
