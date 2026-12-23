// C21 FullWidth — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout → Stacks & boxes,
// its YAML panel. No button is pressed.
import { VIEW, scrollNow, scrollTo, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/stacks';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('button', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'FullWidth — a button stretched across the row'), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 640 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(t(page, 'Confirm the booking'), 0.9);
    await s.untilCue(1, -0.3);
    await scrollTo(s, page, t(page, 'Show map'), { top: 215, dur: 1.4 });
    await s.camera([t(page, 'Check-in 14:00'), t(page, 'Show map')], { dur: 1.0, pad: 90, zmax: 1.5 });
    await s.moveTo(t(page, 'Show map'), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'button', c.base + ROUTE);
}
