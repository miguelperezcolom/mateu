// C104 Add-on picker — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Interactive widgets → AddOnPicker & PaymentPicker: the ticket extras of its Java
// panel, adding two (each one only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/interactive-widgets/pickers';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('extras', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.locator(mt('AddOnPicker', 'mateu-addon-picker')).nth(0), 340);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('AddOnPicker', 'mateu-addon-picker')).nth(0), { dur: 1.0, pad: 60, zmax: 1.6 });
    await s.moveTo(page.locator(mt('AddOnPicker', 'mateu-addon-picker')).nth(0).getByText('Guided tour', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('AddOnPicker', 'mateu-addon-picker')).nth(0).getByText('Included', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'extras', c.base + ROUTE);

  await c.shot('add', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.locator(mt('AddOnPicker', 'mateu-addon-picker')).nth(0), 540);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 800 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.locator(mt('AddOnPicker', 'mateu-addon-picker')).first().getByRole('button').nth(0));
    await waitOn(s, visible(page.locator(mt('AddOnPicker', 'mateu-addon-picker')).getByText(/13.50/).filter({ visible: true }).first()), 'AddOnPicker, mateu-addon-picker)).getByText(/13.50/).filter({ visible: true }).first()');
    await s.hold(1.4);
    await s.untilCue(1, -0.2);
    await s.click(page.locator(mt('AddOnPicker', 'mateu-addon-picker')).first().getByRole('button').nth(2));
    await waitOn(s, visible(page.locator(mt('AddOnPicker', 'mateu-addon-picker')).getByText(/19.50/).filter({ visible: true }).first()), 'AddOnPicker, mateu-addon-picker)).getByText(/19.50/).filter({ visible: true }).first()');
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'add', c.base + ROUTE);
}
