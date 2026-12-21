// C92 Dialog — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Overlays → Dialog & ConfirmDialog: the dialog of the first button, asking for the loan
// (it only returns a message), then the modeless one, closed from its header
// (the modeless dialog is not dragged: draggable/resizable/top/left do nothing on the web renderers yet).
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/overlays/dialog';
const t = (page, text) => page.getByText(text, { exact: true }).first();

export async function run(c) {
  await c.shot('modal', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, t(page, 'Open a dialog'), 620);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(t(page, 'Open a dialog'));
    await page.getByText(/Vincent van Gogh, June 1889/).first().waitFor({ timeout: 5000 });
    await s.hold(1.0);
    await s.untilCue(1, -0.2);
    await s.click(page.locator('vaadin-button').getByText('Request a loan', { exact: true }).last());
    await page.getByText(/Loan request sent/).first().waitFor({ timeout: 5000 });
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'modal', c.base + ROUTE);

  await c.shot('modeless', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, t(page, 'Open a dialog'), 620);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(t(page, 'Open a modeless, draggable dialog'));
    await page.getByText(/Drag me by the header/).first().waitFor({ timeout: 5000 });
    await s.hold(0.4);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator('mateu-dialog').nth(0).getByText('Drag me by the header').first(), 0.8);
    await s.hold(0.6);
    await s.click(page.locator('mateu-dialog').locator('button.dialog-close').last());
    await s.hold(2.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'modeless', c.base + ROUTE);
}
