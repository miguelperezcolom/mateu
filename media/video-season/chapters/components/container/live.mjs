// C20 Container — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout → Stacks & boxes,
// its YAML panel. No button is pressed.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/stacks';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('boxes', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'HorizontalLayout — flexGrows share the width 2:1'), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 640 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([t(page, 'HorizontalLayout — flexGrows share the width 2:1'), t(page, 'Side column (1/3): the folio')], { dur: 1.0, pad: 90, zmax: 1.4 });
    await s.moveTo(t(page, 'Main column (2/3): the reservation details'), 0.9);
    await s.untilCue(1, -0.3);
    await s.moveTo(t(page, 'Side column (1/3): the folio'), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'boxes', c.base + ROUTE);

  await c.shot('div', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'Div — a block of text, or of children'), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 640 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([t(page, 'A Div holding plain text — handy for a styled block.'), t(page, 'Late check-out')], { dur: 1.0, pad: 90, zmax: 1.6 });
    await s.moveTo(t(page, 'A Div holding plain text — handy for a styled block.'), 0.9);
    await s.untilCue(1, -0.3);
    await s.moveTo(t(page, 'Late check-out'), 0.9);
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'div', c.base + ROUTE);
}
