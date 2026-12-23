// C80 Org chart — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → OrgChart: the tree of its YAML panel, the same
// tree in focus, moving to another person, then the Java one, pressing a node (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/org-chart';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('tree', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('OrgChart', 'mateu-org-chart')).nth(0), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('OrgChart', 'mateu-org-chart')).nth(0), { dur: 1.0, pad: 40, zmax: 1.35 });
    await s.moveTo(page.locator(mt('OrgChart', 'mateu-org-chart')).nth(0).getByText('Elena Ruiz', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('OrgChart', 'mateu-org-chart')).nth(0).getByText('Fatima Haddad', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('OrgChart', 'mateu-org-chart')).nth(0).getByText('Sofia Lindqvist', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'tree', c.base + ROUTE);

  await c.shot('focus', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('OrgChart', 'mateu-org-chart')).nth(1), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('OrgChart', 'mateu-org-chart')).nth(1), { dur: 1.0, pad: 70, zmax: 1.45 });
    await s.moveTo(page.locator(mt('OrgChart', 'mateu-org-chart')).nth(1).getByText('Aiko Tanaka', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, -0.4);
    await s.click(page.getByRole('button', { name: /Marco Bianchi/ }).first());
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'focus', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('OrgChart', 'mateu-org-chart')).nth(2), 480);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 820 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('OrgChart', 'mateu-org-chart')).nth(2).getByText('Elena Ruiz', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, 0.2);
    await s.click(page.locator(mt('OrgChart', 'mateu-org-chart')).nth(2).getByText('Ana Costa', { exact: true }).filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/Opening the profile of Ana Costa/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(2.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
