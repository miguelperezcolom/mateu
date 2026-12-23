// C94 Drawer — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Overlays → Drawer: the details on the right, made bigger, and the activity log
// at the bottom.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/overlays/drawer';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('details', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, t(page, 'Details (end, maximizable)'), 560);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(t(page, 'Details (end, maximizable)'));
    await page.getByText(/Lillie P. Bliss/).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(0.8);
    await s.untilCue(1, -0.4);
    await s.click(page.getByRole('button', { name: 'Maximize' }).first());
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'details', c.base + ROUTE);

  await c.shot('bottom', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, t(page, 'Details (end, maximizable)'), 560);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(t(page, 'Activity (bottom, collapsible)'));
    await page.getByText('Activity log', { exact: true }).last().waitFor({ timeout: 5000 });
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'bottom', c.base + ROUTE);
}
