// C65 Pricing table — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → Offers & pricing:
// the plans of its YAML panel, then the Java ones, pressing Choose (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/offers-and-pricing';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('plans', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('PricingTable', 'mateu-pricing-table')).nth(0), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('PricingTable', 'mateu-pricing-table')).nth(0), { dur: 1.0, pad: 50, zmax: 1.35 });
    await s.moveTo(page.locator(mt('PricingTable', 'mateu-pricing-table')).nth(0).getByText('Room only', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.moveTo(page.locator(mt('PricingTable', 'mateu-pricing-table')).nth(0).getByText('Half board', { exact: true }).filter({ visible: true }).first(), 1.1);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('PricingTable', 'mateu-pricing-table')).nth(0).getByText('Bed & breakfast', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'plans', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('PricingTable', 'mateu-pricing-table')).nth(1), 500);
    await s.cameraNow('full');
    await s.moveTo({ x: 1400, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('PricingTable', 'mateu-pricing-table')).nth(1).getByText('Choose', { exact: true }).nth(1), 0.9);
    await s.untilCue(1, 0.6);
    await s.click(page.locator(mt('PricingTable', 'mateu-pricing-table')).nth(1).getByText('Choose', { exact: true }).nth(1));
    await waitOn(s, visible(page.getByText(/^Plan chosen/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(3.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
