// C98 Tree grid — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Listings & data → Grid, GridColumn & GridGroupColumn: the tree at the end of its
// Java panel, opening its two departments.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/listings-and-data/grid';
const t = (page, text) => page.getByText(text, { exact: true }).first();

export async function run(c) {
  await c.shot('tree', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator('vaadin-grid').nth(2), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator('vaadin-grid').nth(2), { dur: 1.0, pad: 80, zmax: 1.55 });
    await s.moveTo(page.locator('vaadin-grid').nth(2).getByText('Paintings', { exact: true }).first(), 0.9);
    await s.hold(0.4);
    await s.untilCue(1, -0.4);
    await s.click(page.locator('vaadin-grid').nth(2).locator('vaadin-grid-tree-toggle').nth(0));
    await s.hold(0.9);
    await s.moveTo(page.locator('vaadin-grid').nth(2).getByText('Impressionism', { exact: true }).first(), 0.7);
    await s.untilCue(2, -0.3);
    await s.click(page.locator('vaadin-grid').nth(2).getByText('Sculpture', { exact: true }).first());
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'tree', c.base + ROUTE);
}
