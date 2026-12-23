// C38 Badge — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Images, icons,
// avatars & badges, its YAML panel. Nothing is pressed.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/media-and-badges';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('colours', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'Pending'), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([t(page, 'Pending'), t(page, 'Group')], { dur: 1.0, pad: 110, zmax: 2.0 });
    await s.moveTo(t(page, 'Pending'), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(t(page, 'Confirmed'), 0.6);
    await s.hold(0.4);
    await s.moveTo(t(page, 'Cancelled'), 0.6);
    await s.hold(0.4);
    await s.moveTo(t(page, 'Overbooked'), 0.6);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'colours', c.base + ROUTE);

  await c.shot('shapes', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'Pending'), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    // the whole badge row, first to last: a zoom on VIP…Details alone cut the row (and the picture beside it) at the
    // left edge, more on the renderers whose badges are wider
    await s.camera([t(page, 'Pending'), t(page, 'Details')], { dur: 1.0, pad: 60, zmax: 1.8 });
    await s.moveTo(t(page, 'VIP'), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(t(page, '3 nights'), 0.6);
    await s.hold(0.5);
    await s.moveTo(t(page, 'Small'), 0.6);
    await s.untilCue(2, -0.4);
    await s.moveTo(t(page, 'Paid'), 0.6);
    await s.hold(0.5);
    await s.moveTo(t(page, 'Details'), 0.7);
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'shapes', c.base + ROUTE);
}
