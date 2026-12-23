// C45 Not found — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Notices, callouts & empty
// states, its YAML panel, Nothing is pressed.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/notices';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('page', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'Booking not found'), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([t(page, 'Booking not found'), page.getByText('Back to the Explorer').filter({ visible: true }).first()], { dur: 1.0, pad: 190, zmax: 1.7 });
    await s.moveTo(t(page, 'Booking not found'), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(t(page, 'There is no booking HB-99999. It may have been cancelled or merged.'), 0.8);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'page', c.base + ROUTE);

  await c.shot('back', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'Booking not found'), 420);
    await s.cameraNow([t(page, 'Booking not found'), page.getByText('Back to the Explorer').filter({ visible: true }).first()], { pad: 150, zmax: 2.1 });
    await s.moveTo({ x: 1100, y: 640 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.getByText('Back to the Explorer').filter({ visible: true }).first(), 0.9);
    await s.hold(2.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'back', c.base + ROUTE);
}
