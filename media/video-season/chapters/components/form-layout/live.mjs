// C16 Form layout — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Fields & forms →
// Form fields & layout: the YAML example, then the Java class. Register is not pressed.
import { VIEW, scrollNow, scrollTo, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/fields/form-layout';

export async function run(c) {
  const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
  await c.shot('yaml', c.open(ROUTE, 'text=Form fields & layout'), async (s, page) => {
    await scrollNow(page, t(page, 'In YAML'), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([t(page, 'Guest'), page.getByLabel('VIP guest').first()], { dur: 1.0, pad: 50, zmax: 1.4 });
    await s.moveTo(page.getByLabel('Email', { exact: true }).first(), 0.8);
    await s.untilCue(1, -0.8);
    await scrollTo(s, page, t(page, 'Stay preferences'), { top: 140, dur: 0.9 });
    await s.camera([t(page, 'Stay preferences'), page.getByLabel('Guests', { exact: true }).first()], { dur: 0.9, pad: 60, zmax: 1.4 });
    await s.untilCue(2, -0.8);
    await scrollTo(s, page, t(page, 'Payment'), { top: 160, dur: 0.9 });
    await s.camera([t(page, 'Payment'), t(page, 'Cancellation policy')], { dur: 0.9, pad: 80, zmax: 1.4 });
    await s.moveTo(page.getByLabel('Paid on', { exact: true }).first(), 0.8);
    await s.hold(0.8);
    await s.moveTo(t(page, 'Free cancellation until 48 h before arrival.'), 0.8);
    await s.hold(1.0);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'yaml', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=Form fields & layout'), async (s, page) => {
    await scrollNow(page, t(page, 'Guest registration'), 120);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.hold(0.6);
    await scrollTo(s, page, t(page, 'Guest registration'), { top: -260, dur: 2.4 });
    await s.hold(1.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
