// C105 Payment picker — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Interactive widgets → AddOnPicker & PaymentPicker: the payment of its Java panel,
// choosing cash and charging (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/interactive-widgets/pickers';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('methods', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.locator(mt('PaymentPicker', 'mateu-payment-picker')).nth(0), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('PaymentPicker', 'mateu-payment-picker')).nth(0), { dur: 1.0, pad: 80, zmax: 1.6 });
    await s.moveTo(page.locator(mt('PaymentPicker', 'mateu-payment-picker')).nth(0).getByText('Card', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('PaymentPicker', 'mateu-payment-picker')).nth(0).getByText('47.00').filter({ visible: true }).first(), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'methods', c.base + ROUTE);

  await c.shot('charge', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.locator(mt('PaymentPicker', 'mateu-payment-picker')).nth(0), 480);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.locator(mt('PaymentPicker', 'mateu-payment-picker')).nth(0).getByText('Cash', { exact: true }).filter({ visible: true }).first());
    await s.hold(0.8);
    await s.untilCue(1, -0.2);
    await s.click(page.locator(mt('PaymentPicker', 'mateu-payment-picker')).nth(0).getByText('Charge', { exact: true }).filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/Charged by cash/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'charge', c.base + ROUTE);
}
