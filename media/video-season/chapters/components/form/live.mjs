// C15 Form — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Fields & forms →
// Form (a page): the YAML page, then the Java one, pressing Send confirmation (it only returns a message).
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/fields/form';

export async function run(c) {
  const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
  await c.shot('yaml', c.open(ROUTE, 'text=Form (a page)'), async (s, page) => {
    await scrollNow(page, t(page, 'A whole page, authored in YAML'), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 730 }, 0.01);
    await s.untilCue(0, 0.8);
    await s.moveTo(page.getByText('Booking HB-20431', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.9);
    await s.moveTo(t(page, '€ 1,284.00'), 1.0);
    await s.untilCue(1, -0.5);
    await s.moveTo(t(page, 'Confirmed'), 0.8);
    await s.untilCue(2, -0.4);
    await s.moveTo(page.getByLabel('Email', { exact: true }).first(), 0.9);
    await s.hold(1.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'yaml', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=Form (a page)'), async (s, page) => {
    await scrollNow(page, t(page, 'The same page in Java (fluent Form)'), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1100, y: 730 }, 0.01);
    const send = page.getByRole('button', { name: 'Send confirmation' }).first();
    await s.moveTo(send, 0.9);
    await s.untilCue(1, 0.7);
    await s.click(send);
    const toast = page.getByText(/Confirmation sent to/).filter({ visible: true }).first();
    await toast.waitFor({ timeout: 5000 });
    await s.moveTo({ x: 1040, y: 560 }, 0.8);
    await s.hold(3.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
