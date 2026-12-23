// C78 Calendar — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → Calendar: the month of its YAML panel
// and its other views, then the Java one, pressing an event and a date (they only return a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/calendar';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('month', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Calendar', 'mateu-calendar')).nth(0), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Calendar', 'mateu-calendar')).nth(0), { dur: 1.0, pad: 30, zmax: 1.3 });
    await s.moveTo(page.locator(mt('Calendar', 'mateu-calendar')).nth(0).getByText('School visit').filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('Calendar', 'mateu-calendar')).nth(0).getByText('Sold out', { exact: true }).filter({ visible: true }).first(), 1.0);
    await s.hold(0.6);
    await s.moveTo(page.locator(mt('Calendar', 'mateu-calendar')).nth(0).getByText('Closed', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'month', c.base + ROUTE);

  await c.shot('views', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Calendar', 'mateu-calendar')).nth(0), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 720 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.locator(mt('Calendar', 'mateu-calendar')).nth(0).getByText('Week', { exact: true }).filter({ visible: true }).first());
    await s.hold(1.3);
    await s.untilCue(1, -0.4);
    await s.click(page.locator(mt('Calendar', 'mateu-calendar')).nth(0).getByText('List', { exact: true }).filter({ visible: true }).first());
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'views', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Calendar', 'mateu-calendar')).nth(1), 310);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 720 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.locator(mt('Calendar', 'mateu-calendar')).nth(1).getByText('Guided tour').filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/Guided tour — /).filter({ visible: true }).first()), 'page.getByText(/Guided tour — /).filter({ visible: true }).first()');
    await s.hold(2.2);
    await s.untilCue(1, 0.2);
    await s.click(page.locator(mt('Calendar', 'mateu-calendar')).nth(1).getByText('18', { exact: true }).filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/You picked/).filter({ visible: true }).first()), 'page.getByText(/You picked/).filter({ visible: true }).first()');
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
