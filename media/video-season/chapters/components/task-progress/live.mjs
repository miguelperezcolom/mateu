// C68 Task progress — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → Progress &
// checklists: the two counters of its YAML panel, then the Java one, pressing Register next (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/progress';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('both', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('TaskProgress', 'mateu-task-progress')).nth(0), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('TaskProgress', 'mateu-task-progress')).nth(0), page.locator(mt('TaskProgress', 'mateu-task-progress')).nth(1)], { dur: 1.0, pad: 110, zmax: 1.9 });
    await s.moveTo(page.locator(mt('TaskProgress', 'mateu-task-progress')).nth(0).getByText('Guests registered', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('TaskProgress', 'mateu-task-progress')).nth(0).getByText('2/3', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('TaskProgress', 'mateu-task-progress')).nth(1).getByText('Key cards encoded', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'both', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('TaskProgress', 'mateu-task-progress')).nth(2), 480);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 720 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('TaskProgress', 'mateu-task-progress')).nth(2), 0.9);
    await s.untilCue(1, 0.4);
    await s.click(page.locator(mt('TaskProgress', 'mateu-task-progress')).nth(2).getByText('Register next').filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/Scanning the document of guest 2/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
