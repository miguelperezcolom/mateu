// C29 Separator — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout → Stacks & boxes,
// its YAML panel. No button is pressed.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/stacks';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('line', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'HorizontalLayout — flexGrows share the width 2:1'), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 640 }, 0.01);
    const lines = page.locator('hr');
    const at = async (i) => { const b = await lines.nth(i).boundingBox(); return { x: b.x + b.width * 0.3, y: b.y }; };
    await s.untilCue(0, 0.4);
    // close enough for a one-pixel line to be seen
    await s.camera([t(page, 'Main column (2/3): the reservation details'), t(page, 'VerticalLayout — padding, items aligned to the END')], { dur: 1.0, pad: 60, zmax: 2.2 });
    await s.moveTo(await at(0), 0.9);
    await s.untilCue(1, -0.2);
    await s.camera([t(page, 'Total  € 1,204.00'), t(page, 'Div — a block of text, or of children')], { dur: 1.2, pad: 60, zmax: 1.8 });
    await s.moveTo(await at(1), 0.8);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'line', c.base + ROUTE);
}
