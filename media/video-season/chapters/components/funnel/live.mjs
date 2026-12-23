// C75 Funnel — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → Charts, trends,
// funnels & heatmaps: the ticket sales of its YAML panel, then the newsletter built in Java.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/charts';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('sales', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Funnel', 'mateu-funnel')).nth(0), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Funnel', 'mateu-funnel')).nth(0), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('Funnel', 'mateu-funnel')).nth(0).getByText('52,000').filter({ visible: true }).first(), 0.9);
    await s.hold(0.2);
    await s.moveTo(page.locator(mt('Funnel', 'mateu-funnel')).nth(0).getByText('18,400').filter({ visible: true }).first(), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('Funnel', 'mateu-funnel')).nth(0).getByText('35%').filter({ visible: true }).first(), 0.7);
    await s.hold(0.6);
    await s.moveTo(page.locator(mt('Funnel', 'mateu-funnel')).nth(0).getByText('5,100').filter({ visible: true }).first(), 1.0);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'sales', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Funnel', 'mateu-funnel')).nth(1), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Funnel', 'mateu-funnel')).nth(1), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('Funnel', 'mateu-funnel')).nth(1).getByText('Newsletter sent', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.moveTo(page.locator(mt('Funnel', 'mateu-funnel')).nth(1).getByText('940').filter({ visible: true }).first(), 1.2);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
