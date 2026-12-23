// C14 Read-only text — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Behaviour → Forms →
// Plain-text rendering: first in the usual 1600 px window, then in a 560 px one (phone width) where the
// one-line value is cut and the @Multiline one wraps.
import { VIEW, scrollNow, scrollTo, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/plain-text';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Plain-text rendering'), async (s, page) => {
    await scrollNow(page, page.getByText('A read-only guest card', { exact: true }), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.getByText('Name', { exact: true }).filter({ visible: true }).first(), page.getByText('Nights', { exact: true }).filter({ visible: true }).first()], { dur: 1.0, pad: 120, zmax: 1.5 });
    await s.untilCue(1, -0.4);
    await s.camera([page.getByText('Preferences cut', { exact: true }).last(), page.getByText('Preferences wrapped', { exact: true }).last()], { dur: 1.0, pad: 120, zmax: 1.4 });
    await s.hold(1.4);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);

  await c.shot('narrow', c.open(ROUTE, 'text=Plain-text rendering'), async (s, page) => {
    const cut = page.getByText('Preferences cut', { exact: true }).last();
    const wrapped = page.getByText('Preferences wrapped', { exact: true }).last();
    await scrollNow(page, cut, 116);
    await s.cameraNow('full');
    await s.moveTo({ x: 500, y: 215 }, 0.01);
    await s.untilCue(1, -0.6);
    await s.moveTo(cut, 0.8, 150, 48);
    await s.hold(1.2);
    await scrollTo(s, page, wrapped, { top: 116, dur: 0.9 });
    await s.moveTo(wrapped, 0.6, 210, 70);
    await s.hold(1.4);
    await s.park(0.6);
  }, { viewport: { w: 560, h: 315 }, scale: 3.5 });
  await setOrigin(c, 'narrow', c.base + ROUTE);
}
