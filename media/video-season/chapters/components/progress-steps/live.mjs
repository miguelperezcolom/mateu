// C67 Progress steps — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → Progress &
// checklists: the two step lists of its YAML panel, then the one built in Java.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/progress';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('row', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(0), 360);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(0), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(0).getByText('Identity', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.2);
    await s.moveTo(page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(0).getByText('Payment', { exact: true }).filter({ visible: true }).first(), 0.7);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(0).getByText('Room', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.hold(0.5);
    await s.moveTo(page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(0).getByText('Welcome', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'row', c.base + ROUTE);

  await c.shot('column', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(1), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(1), page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(1), 420), { dur: 1.0, pad: 90, zmax: 1.9 });
    await s.moveTo(page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(1).getByText('Booked', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(1).getByText('Checked in', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'column', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(2), 400);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(2), { dur: 1.0, pad: 100, zmax: 1.5 });
    await s.moveTo(page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(2).getByText('Identity', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.2);
    await s.moveTo(page.locator(mt('ProgressSteps', 'mateu-progress-steps')).nth(2).getByText('Payment', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
