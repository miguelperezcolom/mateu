// C24 MasterDetailLayout — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout → Split & master-detail,
// its YAML panel.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/split-and-master-detail';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('panes', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'In YAML'), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([t(page, 'Room 103'), t(page, 'The detail pane sits below the master here (orientation: vertical).')], { dur: 1.0, pad: 90, zmax: 1.35 });
    await s.moveTo(t(page, 'Room 103'), 0.9);
    await s.hold(0.5);
    await s.moveTo(t(page, 'Inspected'), 0.9);
    await s.untilCue(1, -0.3);
    await s.moveTo(t(page, 'The detail pane sits below the master here (orientation: vertical).'), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'panes', c.base + ROUTE);
}
