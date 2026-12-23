// C59 Stat — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → KPIs, stats &
// meters: the stats of its YAML panel, then the Java one, pressing it (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/kpis';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('row', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Stat', 'mateu-stat')).nth(3), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('Stat', 'mateu-stat')).nth(3), page.locator(mt('Stat', 'mateu-stat')).nth(5)], { dur: 1.0, pad: 100, zmax: 1.9 });
    await s.moveTo(page.locator(mt('Stat', 'mateu-stat')).nth(3).getByText('184,320').filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.moveTo(page.locator(mt('Stat', 'mateu-stat')).nth(4).getByText('14', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('Stat', 'mateu-stat')).nth(5).getByText('2.8').filter({ visible: true }).first(), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo({ x: 372, y: 435 }, 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'row', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Stat', 'mateu-stat')).nth(6), 500);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 720 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('Stat', 'mateu-stat')).nth(6).getByText('184,320').filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, 0.6);
    await s.click(page.locator(mt('Stat', 'mateu-stat')).nth(6).getByText('184,320').filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/Room revenue by segment/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(3.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
