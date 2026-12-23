// C18 Board layout — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout → Board &
// dashboard layouts (the BoardLayout of the YAML example). Tiles are found by their text.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/board-and-dashboard-layout';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Board & dashboard layouts'), async (s, page) => {
    const t = (x) => page.getByText(x, { exact: true }).filter({ visible: true }).first();
    await scrollNow(page, page.getByText('In YAML', { exact: true }).filter({ visible: true }).first(), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.camera([t('Occupancy'), t('Departures'), t('All payments reconciled')], { dur: 1.0, pad: 60, zmax: 1.5 });
    await s.moveTo(t('87%'), 0.8);
    await s.hold(0.4);
    await s.moveTo(t('42'), 0.6);
    await s.moveTo(t('38'), 0.6);
    await s.untilCue(1, -0.4);
    await s.moveTo(t('3 rooms out of order'), 0.7);
    await s.hold(0.6);
    await s.moveTo(t('All payments reconciled'), 0.7);
    await s.untilCue(2, 0.6);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
