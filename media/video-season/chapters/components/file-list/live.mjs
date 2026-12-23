// C57 File list — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Timeline, comments & files:
// the files of its YAML panel, then the Java one, pressing the invoice (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/activity';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('files', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('FileList', 'mateu-file-list')).nth(0), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('FileList', 'mateu-file-list')).nth(0), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('FileList', 'mateu-file-list')).nth(0).getByText('passport-lucia-fernandez.pdf', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('FileList', 'mateu-file-list')).nth(0).getByText('412 KB', { exact: true }).filter({ visible: true }).first(), 1.0);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('FileList', 'mateu-file-list')).nth(0).getByText('room-102-view.svg', { exact: true }).filter({ visible: true }).first(), 1.0);
    await s.hold(0.4);
    await s.moveTo({ x: 1358, y: 492 }, 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'files', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('FileList', 'mateu-file-list')).nth(1), 540);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 720 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('FileList', 'mateu-file-list')).nth(1).getByText('invoice-HB-20431.pdf', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, 0.5);
    await s.click(page.locator(mt('FileList', 'mateu-file-list')).nth(1).getByText('invoice-HB-20431.pdf', { exact: true }).filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/Generating invoice/).filter({ visible: true })), 'the message /Generating invoice/');   // filmed: the page clock runs only per frame
    await s.hold(3.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
