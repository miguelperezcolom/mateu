// C14 Read-only text — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Behaviour → Forms →
// Plain-text rendering: first in the usual 1600 px window, then in a 480 px one (phone width) where the
// one-line value is cut and the @Multiline one wraps.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/plain-text';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Plain-text rendering'), async (s, page) => {
    await scrollNow(page, page.getByText('A read-only guest card', { exact: true }), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.getByText('Name', { exact: true }).first(), page.getByText('Nights', { exact: true }).first()], { dur: 1.0, pad: 120, zmax: 1.5 });
    await s.untilCue(1, -0.4);
    await s.camera([page.getByText('Preferences cut', { exact: true }).first(), page.getByText('Preferences wrapped', { exact: true }).first()], { dur: 1.0, pad: 120, zmax: 1.4 });
    await s.hold(1.4);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);

  await c.shot('narrow', c.open(ROUTE, 'text=Plain-text rendering'), async (s, page) => {
    await scrollNow(page, page.getByText('Nights', { exact: true }).first(), 80);
    await s.cameraNow('full');
    await s.moveTo({ x: 420, y: 200 }, 0.01);
    await s.untilCue(1, -0.6);
    const cut = page.getByText('Preferences cut', { exact: true }).first();
    await s.moveTo(cut, 0.8, 120, 40);
    await s.hold(1.2);
    await s.moveTo(page.getByText('Preferences wrapped', { exact: true }).first(), 0.8, 120, 50);
    await s.hold(1.4);
    await s.park(0.6);
  }, { viewport: { w: 480, h: 270 }, scale: 4 });
  await setOrigin(c, 'narrow', c.base + ROUTE);
}
