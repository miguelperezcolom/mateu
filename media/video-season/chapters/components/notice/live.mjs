// C40 Notice — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Notices, callouts & empty
// states, its YAML panel, then the Java one, pressing Review (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/notices';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('themes', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Notice', 'mateu-notice')).nth(0), 220);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('Notice', 'mateu-notice')).nth(0), page.locator(mt('Notice', 'mateu-notice')).nth(3)], { dur: 1.0, pad: 60, zmax: 1.4 });
    await s.moveTo(t(page, 'Pre-check-in is open for tomorrow\'s arrivals.'), 0.9);
    await s.hold(0.3);
    await s.moveTo(t(page, 'Payment of € 1,284.00 received.'), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(t(page, 'Since 09:10'), 0.9);
    await s.untilCue(2, -0.4);
    await s.moveTo(t(page, 'Card declined — ask for another payment method.'), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'themes', c.base + ROUTE);

  await c.shot('extras', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Notice', 'mateu-notice')).nth(4), 220);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('Notice', 'mateu-notice')).nth(4), page.locator(mt('Notice', 'mateu-notice')).nth(6)], { dur: 1.0, pad: 60, zmax: 1.4 });
    await s.moveTo(t(page, 'Guests registered: 2 of 3'), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(t(page, 'A notice can hold components:'), 0.8);
    await s.moveTo(t(page, 'Pax 2 ✓'), 0.8);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'extras', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'With their actions wired — in Java'), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.getByRole('button', { name: 'Review', exact: true }).first(), 0.9);
    await s.untilCue(1, 0.5);
    await s.click(page.getByRole('button', { name: 'Review', exact: true }).first());
    await waitOn(s, visible(page.getByText(/^Opening the 2 complaints/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(3.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
