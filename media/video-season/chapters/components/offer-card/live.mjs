// C64 Offer card — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → Offers & pricing:
// the three cards of its YAML panel, then the Java ones, pressing Upgrade (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/offers-and-pricing';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('cards', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('OfferCard', 'mateu-offer-card')).nth(0), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('OfferCard', 'mateu-offer-card')).nth(0), page.locator(mt('OfferCard', 'mateu-offer-card')).nth(2)], { dur: 1.0, pad: 50, zmax: 1.3 });
    await s.moveTo(page.locator(mt('OfferCard', 'mateu-offer-card')).nth(1).getByText('Junior suite', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.moveTo(page.locator(mt('OfferCard', 'mateu-offer-card')).nth(1).getByRole('button', { name: /Upgrade/ }).first(), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('OfferCard', 'mateu-offer-card')).nth(0).getByText('Current room', { exact: true }).filter({ visible: true }).first(), 1.0);
    await s.hold(0.6);
    await s.moveTo(page.locator(mt('OfferCard', 'mateu-offer-card')).nth(2).getByText(/^\s*Added\b/).filter({ visible: true }).first(), 1.1);
    await s.hold(1.5);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'cards', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('OfferCard', 'mateu-offer-card')).nth(3), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 720 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('OfferCard', 'mateu-offer-card')).nth(4).getByRole('button', { name: /Upgrade/ }).first(), 0.9);
    await s.untilCue(1, 0.6);
    await s.click(page.locator(mt('OfferCard', 'mateu-offer-card')).nth(4).getByRole('button', { name: /Upgrade/ }).first());
    await waitOn(s, visible(page.getByText(/Upgraded to the junior suite/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(3.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
