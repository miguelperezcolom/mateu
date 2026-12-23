// C2 Number fields — what is filmed: the Mateu Explorer (demo/demo-explorer), entries Behaviour → Forms →
// Every basic field type and Money fields. Read-only: values are typed, no action button is pressed.
// Renderer-neutral: fields are found by their accessible label.
import { VIEW, waitOn, scrollNow, scrollTo, setOrigin } from '../../../scripts/explorer.mjs';

const BASIC = '/behaviour/forms/field-types-basic';
const MONEY = '/behaviour/forms/stereotype-money';

export async function run(c) {
  const field = (page, label) => page.getByLabel(label, { exact: true }).first();

  await c.shot('basic', c.open(BASIC, 'text=Every basic field type'), async (s, page) => {
    await scrollNow(page, page.getByText('All of them', { exact: true }), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 1.2);
    await s.camera([field(page, 'Integer'), field(page, 'Decimal')], { dur: 1.0, pad: 140, zmax: 1.6 });
    await s.untilCue(1, -0.3);
    await s.click(field(page, 'Integer'), { dur: 0.7 });
    await s.press('ControlOrMeta+A');
    await s.type('120');
    await waitOn(s, async () => (await field(page, 'Integer').inputValue()) === '120', 'Integer = 120');
    await s.untilCue(2, -0.3);
    await s.click(field(page, 'Decimal'), { dur: 0.7 });
    await s.press('ControlOrMeta+A');
    await s.type('2.75');
    await waitOn(s, async () => (await field(page, 'Decimal').inputValue()) === '2.75', 'Decimal = 2.75');
    await s.hold(1.2);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'basic', c.base + BASIC);

  await c.shot('money', c.open(MONEY, 'text=Money fields'), async (s, page) => {
    await scrollNow(page, page.getByText('Invoice amounts', { exact: true }), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, -0.6);
    await s.camera(field(page, 'Subtotal'), { dur: 0.9, pad: 150, zmax: 1.6 });
    await s.moveTo(field(page, 'Subtotal'), 0.8);
    await s.untilCue(1, -0.5);
    const credit = page.getByText('250,000.00', { exact: true }).filter({ visible: true }).first();
    await s.camera([page.getByText('Credit limit', { exact: true }).filter({ visible: true }).first(), credit], { dur: 0.9, pad: 120, zmax: 1.6 });
    await s.moveTo(credit, 0.8);
    await s.untilCue(2, -0.5);
    const deposit = page.getByText('€1,200.75', { exact: true }).filter({ visible: true }).first();
    await s.camera([page.getByText('Deposit', { exact: true }).filter({ visible: true }).first(), deposit], { dur: 0.9, pad: 120, zmax: 1.6 });
    await s.moveTo(deposit, 0.8);
    await s.hold(1.4);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'money', c.base + MONEY);
}
