// C96 Grid — what is filmed: the Mateu Explorer (demo/demo-explorer on Mateu 3.1.2), entry Components → Listings
// & data → Grid. A column is sorted and a tree row expanded; the clickable Title column is NOT clicked (it runs
// an action; filmed on 3.1.2, before the busy button of 3.2.0). Renderer-neutral: cells and headers by their text.
import { VIEW, waitOn, visible, scrollNow, scrollTo, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/listings-and-data/grid';

export async function run(c) {
  const url = c.base + ROUTE;
  const txt = (page, t) => page.getByText(t, { exact: true }).filter({ visible: true }).first();

  await c.shot('yaml', c.open(ROUTE, 'text=Grid, GridColumn & GridGroupColumn'), async (s, page) => {
    await scrollNow(page, txt(page, 'In YAML — groups, a frozen column, money and dates'), 150);
    await s.cameraNow('full');
    await s.moveTo({ x: 1000, y: 600 }, 0.01);
    await s.untilCue(1, -0.4);
    const grid = [txt(page, 'Work'), txt(page, 'Insured value'), txt(page, 'Loan'), txt(page, 'Water Lilies')];   // the whole table, money column included
    await s.camera(grid, { dur: 1.0, pad: 40, zmax: 1.4 });
    await s.moveTo(txt(page, 'Loan'), 0.9);
    await s.untilCue(2, -0.3);
    await s.click(txt(page, 'Artist'), { dur: 0.8 });
    await waitOn(s, async () => (await page.getByText(/^(Claude Monet|Diego Velázquez|Gustav Klimt|Vincent van Gogh)$/).filter({ visible: true }).first().textContent()) === 'Claude Monet', 'the sorted rows');
    await s.hold(1.0);
    await s.untilCue(3, -0.3);
    await s.moveTo(txt(page, '12/1/2026'), 0.8);
    await s.hold(0.6);
    await s.moveTo(txt(page, '150,000,000.00'), 0.9);
    await s.hold(1.2);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'yaml', url);

  await c.shot('java', c.open(ROUTE, 'text=Grid, GridColumn & GridGroupColumn'), async (s, page) => {
    await scrollNow(page, txt(page, 'In Java — a clickable column and a tree'), 120);
    await s.cameraNow('full');
    await s.moveTo({ x: 1000, y: 600 }, 0.01);
    await s.hold(0.3);
    await s.moveTo(txt(page, 'Sunflowers'), 0.9);
    await s.hold(0.5);
    await s.moveTo(txt(page, 'The Bedroom'), 0.6);
    await s.untilCue(1, -0.3);
    await s.camera([txt(page, 'A tree grid:'), txt(page, 'Sculpture')], { dur: 0.9, pad: 80, zmax: 1.4 });
    await s.click(txt(page, 'Paintings'), { dur: 0.8 });
    await waitOn(s, visible(page.getByText('Impressionism', { exact: true })), 'the expanded department');
    await s.hold(1.2);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'java', url);
}
