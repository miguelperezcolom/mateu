// C77 Gantt — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → Gantt: the plan of its YAML panel,
// then the Java one, pressing a bar (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/gantt';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

// a task's bar by its accessible name ("<task>, <from> to <to>, …"): Vaadin draws an img, the React kits a button
const bar = (g, task) => g.getByLabel(new RegExp(`^${task},`)).first();

export async function run(c) {
  await c.shot('plan', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Gantt', 'mateu-gantt')).nth(0), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Gantt', 'mateu-gantt')).nth(0), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(bar(page.locator(mt('Gantt', 'mateu-gantt')).nth(0), 'Select the works'), 0.9);
    await s.hold(0.3);
    await s.moveTo(bar(page.locator(mt('Gantt', 'mateu-gantt')).nth(0), 'Negotiate the loans'), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(bar(page.locator(mt('Gantt', 'mateu-gantt')).nth(0), 'Design the rooms'), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'plan', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Gantt', 'mateu-gantt')).nth(1), 470);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 820 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('Gantt', 'mateu-gantt')).nth(1).getByText('Design the rooms', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, 0.2);
    await s.click(bar(page.locator(mt('Gantt', 'mateu-gantt')).nth(1), 'Design the rooms'));
    await waitOn(s, visible(page.getByText(/30% done/).filter({ visible: true })), 'the message /30% done/');   // filmed: the page clock runs only per frame
    await s.hold(2.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
