// C95 Notification — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Overlays → Notification: the toast of its first button (the buttons stay on the page),
// then a Message, for comparison.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/overlays/notification';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('toast', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, t(page, 'Notify'), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(t(page, 'Notify'));
    await page.locator('vaadin-notification-card, [role=alert], [role=status]').filter({ hasText: 'Catalogue exported' }).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(t(page, 'A Message, for comparison'), 0.8);
    await s.hold(2.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'toast', c.base + ROUTE);

  await c.shot('message', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, t(page, 'Notify'), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(t(page, 'A Message, for comparison'));
    await page.locator('vaadin-notification-card, [role=alert], [role=status]').filter({ hasText: 'A Message has a severity' }).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'message', c.base + ROUTE);
}
