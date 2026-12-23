// C23 VerticalLayout — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout → Stacks & boxes,
// its YAML panel. No button is pressed.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/stacks';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('stack', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'VerticalLayout — padding, items aligned to the END'), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 640 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(t(page, 'City tax  € 24.00'), 0.9);
    await s.camera([t(page, 'Subtotal  € 1,180.00'), t(page, 'Total  € 1,204.00')], { dur: 1.0, pad: 90, zmax: 1.7 });
    await s.untilCue(1, -0.3);
    await s.moveTo(t(page, 'Total  € 1,204.00'), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'stack', c.base + ROUTE);
}
