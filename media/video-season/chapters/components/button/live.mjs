// C85 Button — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Actions & navigation → Button, ButtonGroup & split buttons:
// the buttons of its YAML panel, then the Java ones, pressing two (they only return a message).
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/actions-and-navigation/button';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('styles', c.open(ROUTE, 'text=Styles, colours'), async (s, page) => {
    await scrollNow(page, t(page, 'Primary'), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([t(page, 'Primary'), t(page, 'Contrast'), page.getByText('With icons', { exact: true }).filter({ visible: true }).first()], { dur: 1.0, pad: 90, zmax: 1.8 });
    await s.moveTo(t(page, 'Primary'), 0.9);
    await s.hold(0.2);
    await s.moveTo(t(page, 'Tertiary'), 0.7);
    await s.untilCue(1, -0.4);
    await s.moveTo(t(page, 'Error'), 0.9);
    await s.hold(0.2);
    await s.moveTo(t(page, 'Contrast'), 0.7);
    await s.untilCue(2, -0.4);
    await s.moveTo(t(page, 'With icons'), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'styles', c.base + ROUTE);

  await c.shot('press', c.open(ROUTE, 'text=Styles, colours'), async (s, page) => {
    await scrollNow(page, t(page, 'Say hello'), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(t(page, 'Say hello'));
    await page.getByText(/Hello! It is/).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(1.6);
    await s.untilCue(1, 0.1);
    await s.click(t(page, 'Fail'));
    await page.getByText(/Errors stay until/).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'press', c.base + ROUTE);
}
