// C43 Empty state — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Notices, callouts &
// empty states, its YAML panel, then the Java one, pressing New walk-in booking (it only returns a message).
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/notices';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('empty', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByText('No arrivals yet', { exact: true }).nth(0), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.getByText('No arrivals yet', { exact: true }).nth(0), page.getByText('Bookings for today will show up here as they come in.', { exact: true }).filter({ visible: true }).first()], { dur: 1.0, pad: 170, zmax: 2.0 });
    await s.moveTo(page.getByText('No arrivals yet', { exact: true }).nth(0), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.getByText('Bookings for today will show up here as they come in.', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'empty', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'With their actions wired — in Java'), 130);
    await s.cameraNow('full');
    await s.moveTo({ x: 1100, y: 740 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.getByRole('button', { name: 'New walk-in booking', exact: true }).first(), 0.9);
    await s.untilCue(1, 0.5);
    await s.click(page.getByRole('button', { name: 'New walk-in booking', exact: true }).first());
    await page.getByText(/^Starting a walk-in booking/).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(3.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
