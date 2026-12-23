// C103 Record merge — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Listings & data → RecordMerge: the two records of its Java panel, choosing another
// value and hiding the rows that are equal. The merge button is not pressed.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/listings-and-data/record-merge';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('compare', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.locator(mt('RecordMerge', 'mateu-record-merge')).nth(0), 180);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('RecordMerge', 'mateu-record-merge')).nth(0), { dur: 1.0, pad: 30, zmax: 1.5 });
    await s.moveTo(page.locator(mt('RecordMerge', 'mateu-record-merge')).nth(0).getByText(/^\s*Record A-104/).filter({ visible: true }).first(), 0.9);
    await s.hold(0.2);
    await s.moveTo(page.locator(mt('RecordMerge', 'mateu-record-merge')).nth(0).getByText(/^\s*Record A-871/).filter({ visible: true }).first(), 0.7);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('RecordMerge', 'mateu-record-merge')).nth(0).getByText('Zundert, Netherlands', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(2, -0.4);
    await s.moveTo(page.locator(mt('RecordMerge', 'mateu-record-merge')).nth(0).getByText('Q5582').filter({ visible: true }).first(), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'compare', c.base + ROUTE);

  await c.shot('choose', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.locator(mt('RecordMerge', 'mateu-record-merge')).nth(0), 180);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('RecordMerge', 'mateu-record-merge')).nth(0), { dur: 1.0, pad: 30, zmax: 1.5 });
    await s.click(page.locator(mt('RecordMerge', 'mateu-record-merge')).getByText('Zundert', { exact: true }).filter({ visible: true }).first());
    await s.hold(0.8);
    await s.untilCue(1, -0.4);
    await s.click(page.locator(mt('RecordMerge', 'mateu-record-merge')).nth(0).getByText('Show only differences').filter({ visible: true }).first());
    await s.hold(2.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'choose', c.base + ROUTE);
}
