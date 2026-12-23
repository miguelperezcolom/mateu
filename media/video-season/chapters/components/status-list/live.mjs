// C70 Status list — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → Status lists,
// ledger & process monitor: the two lists of its YAML panel, then the Java one, pressing Assign (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/status-lists';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('list', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('StatusList', 'mateu-status-list')).nth(0), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator(mt('StatusList', 'mateu-status-list')).nth(0), page.locator(mt('StatusList', 'mateu-status-list')).nth(0), 420), { dur: 1.0, pad: 80, zmax: 1.8 });
    await s.moveTo(page.locator(mt('StatusList', 'mateu-status-list')).nth(0).getByText('Room 305 — air conditioning', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('StatusList', 'mateu-status-list')).nth(0).getByText('Open', { exact: true }).filter({ visible: true }).first(), 0.7);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('StatusList', 'mateu-status-list')).nth(0).getByText('Marta Ruiz', { exact: true }).filter({ visible: true }).first(), 1.0);
    await s.hold(0.4);
    await s.moveTo(page.locator(mt('StatusList', 'mateu-status-list')).nth(0).getByText('14 rooms inspected', { exact: true }).filter({ visible: true }).first(), 0.7);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'list', c.base + ROUTE);

  await c.shot('rooms', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('StatusList', 'mateu-status-list')).nth(1), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('StatusList', 'mateu-status-list')).nth(1), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('StatusList', 'mateu-status-list')).nth(1).getByText('101', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.2);
    await s.moveTo(page.locator(mt('StatusList', 'mateu-status-list')).nth(1).getByText('Occupied', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.2);
    await s.moveTo(page.locator(mt('StatusList', 'mateu-status-list')).nth(1).getByText('Out of order', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'rooms', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('StatusList', 'mateu-status-list')).nth(2), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 720 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('StatusList', 'mateu-status-list')).nth(2).getByText('Open', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, 0.2);
    await s.click(page.locator(mt('StatusList', 'mateu-status-list')).nth(2).getByText('Assign').filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/Room 305 assigned/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
