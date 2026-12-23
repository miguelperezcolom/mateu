// C69 Checklist — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → Progress &
// checklists: ticking an item of its YAML panel, then one of the Java list, which runs on the server.
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/progress';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('list', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Checklist', 'mateu-checklist')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Checklist', 'mateu-checklist')).nth(0), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('Checklist', 'mateu-checklist')).nth(0).getByText('Bathroom cleaned', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, -0.2);
    await s.click(page.locator(mt('Checklist', 'mateu-checklist')).nth(0).getByText('Minibar restocked', { exact: true }).filter({ visible: true }).first());
    await s.hold(0.4);
    await s.moveTo(page.locator(mt('Checklist', 'mateu-checklist')).nth(0).getByText(/\/\s*4\b/).filter({ visible: true }).first(), 1.0);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'list', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ProgressBar', 'vaadin-progress-bar')).nth(4), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('ProgressBar', 'vaadin-progress-bar')).nth(4), page.locator(mt('Checklist', 'mateu-checklist')).nth(1)], { dur: 1.0, pad: 50, zmax: 1.45 });
    await s.moveTo(page.locator(mt('Checklist', 'mateu-checklist')).nth(1).getByText('Minibar restocked', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, -0.2);
    await s.click(page.locator(mt('Checklist', 'mateu-checklist')).nth(1).getByText('Minibar restocked', { exact: true }).filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/3 of 3 tasks done/).filter({ visible: true }).first()), 'page.getByText(/3 of 3 tasks done/).filter({ visible: true }).first()');
    await s.hold(0.4);
    await s.moveTo(t(page, '3 of 3 tasks done'), 1.0);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
