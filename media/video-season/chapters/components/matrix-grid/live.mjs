// C84 Matrix grid — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Charts & visualisation → MatrixGrid: the tours of its YAML panel, opening its
// totals, then the Java one, changing the quota of a day. The quotas are state of this view: nothing is kept after the visit.
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/visualisation/matrix-grid';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('tours', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('MatrixGrid', 'mateu-matrix-grid')).nth(0), 280);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator(mt('MatrixGrid', 'mateu-matrix-grid')).nth(0), page.locator(mt('MatrixGrid', 'mateu-matrix-grid')).nth(0), 545), { dur: 1.0, pad: 70, zmax: 1.7 });
    await s.moveTo(page.locator(mt('MatrixGrid', 'mateu-matrix-grid')).nth(0).getByText('December', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.moveTo(page.locator(mt('MatrixGrid', 'mateu-matrix-grid')).nth(0).getByRole('row').filter({ hasText: 'French' }).getByRole('gridcell').nth(1), 0.9);
    await s.untilCue(1, -0.3);
    await s.click(page.locator(mt('MatrixGrid', 'mateu-matrix-grid')).nth(0).getByRole('button', { name: /Totals/ }).first());
    await s.hold(0.5);
    await s.moveTo(page.locator(mt('MatrixGrid', 'mateu-matrix-grid')).nth(0).getByRole('row').filter({ hasText: 'All tours' }).getByRole('gridcell').nth(3), 1.0);
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'tours', c.base + ROUTE);

  await c.shot('edit', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('MatrixGrid', 'mateu-matrix-grid')).nth(1), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('MatrixGrid', 'mateu-matrix-grid')).nth(1).getByRole('row').filter({ hasText: 'Left' }).getByRole('gridcell').nth(5), 0.9);
    await s.untilCue(1, -0.2);
    await s.click(page.locator(mt('MatrixGrid', 'mateu-matrix-grid')).nth(1).getByRole('row').filter({ hasText: 'Quota' }).getByRole('gridcell').nth(5));
    await s.hold(0.3);
    await s.press('ControlOrMeta+a');
    await s.type('300');
    await s.press('Enter');
    await waitOn(s, visible(page.getByText(/Quota for 2026-11-14/).filter({ visible: true })), 'the message /Quota for 2026-11-14/');   // filmed: the page clock runs only per frame
    await s.hold(0.4);
    await s.moveTo(page.locator(mt('MatrixGrid', 'mateu-matrix-grid')).nth(1).getByRole('row').filter({ hasText: 'Left' }).getByRole('gridcell').nth(5), 0.8);
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'edit', c.base + ROUTE);
}
