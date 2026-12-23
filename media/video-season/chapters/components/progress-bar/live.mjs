// C66 Progress bar — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → Progress &
// checklists: the four bars of its YAML panel, then the Java one, ticking the last task of its list.
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/progress';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('bars', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ProgressBar', 'vaadin-progress-bar')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('ProgressBar', 'vaadin-progress-bar')).nth(0), page.locator(mt('ProgressBar', 'vaadin-progress-bar')).nth(3)], { dur: 1.0, pad: 70, zmax: 1.35 });
    await s.moveTo(t(page, 'Rooms cleaned: 65%'), 0.9);
    await s.hold(0.2);
    await s.moveTo(t(page, '96 of 120 rooms sold'), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(t(page, 'Overbooking risk'), 0.8);
    await s.untilCue(2, -0.4);
    await s.moveTo(t(page, 'Syncing with the channel manager…'), 0.8);
    await s.hold(2.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'bars', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ProgressBar', 'vaadin-progress-bar')).nth(4), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('ProgressBar', 'vaadin-progress-bar')).nth(4), page.locator(mt('Checklist', 'mateu-checklist')).nth(1)], { dur: 1.0, pad: 50, zmax: 1.45 });
    await s.moveTo(t(page, '2 of 3 tasks done'), 0.9);
    await s.untilCue(1, -0.3);
    await s.click(page.locator(mt('Checklist', 'mateu-checklist')).nth(1).getByText('Minibar restocked', { exact: true }).filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/3 of 3 tasks done/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(0.5);
    await s.moveTo(t(page, '3 of 3 tasks done'), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
