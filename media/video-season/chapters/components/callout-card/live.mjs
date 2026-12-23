// C41 Callout card — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Notices, callouts &
// empty states, its YAML panel, then the Java one, pressing Offer the upgrade (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/notices';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('cards', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('CalloutCard', 'mateu-callout-card')).nth(0), 240);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('CalloutCard', 'mateu-callout-card')).nth(0), page.locator(mt('CalloutCard', 'mateu-callout-card')).nth(1)], { dur: 1.0, pad: 60, zmax: 1.4 });
    await s.moveTo(t(page, 'Upgrade to a junior suite'), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(t(page, 'Loyalty programme'), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'cards', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'With their actions wired — in Java'), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1100, y: 740 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.getByRole('button', { name: 'Offer the upgrade', exact: true }).first(), 0.9);
    await s.untilCue(1, 1.4);
    await s.click(page.getByRole('button', { name: 'Offer the upgrade', exact: true }).first());
    await waitOn(s, visible(page.getByText('Upgrade offered to Lucía Fernández').filter({ visible: true }).first()), 'page.getByText(Upgrade offered to Lucía Fernández).first()');
    await s.moveTo({ x: 1180, y: 700 }, 0.8);
    await s.hold(2.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
