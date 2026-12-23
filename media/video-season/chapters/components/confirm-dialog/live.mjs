// C93 Confirm dialog — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Overlays → Dialog & ConfirmDialog: the question of the third button,
// first its three answers, then archiving instead (it only returns a message).
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/overlays/dialog';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('ask', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, t(page, 'Open a dialog'), 620);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(t(page, 'Delete the record…'));
    await page.getByText(/Delete this record/).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.getByText('Delete', { exact: true }).last(), 0.8);
    await s.hold(0.3);
    await s.moveTo(page.getByText('Archive instead', { exact: true }).last(), 0.7);
    await s.hold(0.3);
    await s.moveTo(page.getByText('Cancel', { exact: true }).last(), 0.7);
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'ask', c.base + ROUTE);

  await c.shot('answer', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, t(page, 'Open a dialog'), 620);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(t(page, 'Delete the record…'));
    await page.getByText(/Delete this record/).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.untilCue(0, 1.6);
    await s.click(page.getByText('Archive instead', { exact: true }).last());
    await page.getByText('Archived instead', { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'answer', c.base + ROUTE);
}
