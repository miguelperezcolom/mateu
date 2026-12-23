// C98 Tree grid — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Listings & data → Grid, GridColumn & GridGroupColumn: the tree at the end of its
// Java panel, opening its two departments.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/listings-and-data/grid';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

// the tree grid (Department · Works), by type and text; a department opens by its name (inside Vaadin's tree
// toggle, the React kits' row button, Redwood's tree cell)
const tree = (page) => page.locator(mt('Grid', 'vaadin-grid')).filter({ hasText: 'Department' }).first();

export async function run(c) {
  await c.shot('tree', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, tree(page), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(tree(page), { dur: 1.0, pad: 80, zmax: 1.55 });
    await s.moveTo(tree(page).getByText('Paintings', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.untilCue(1, -0.4);
    await s.click(tree(page).getByText('Paintings', { exact: true }).filter({ visible: true }).first());
    await s.hold(0.9);
    await s.moveTo(tree(page).getByText('Impressionism', { exact: true }).filter({ visible: true }).first(), 0.7);
    await s.untilCue(2, -0.3);
    await s.click(tree(page).getByText('Sculpture', { exact: true }).filter({ visible: true }).first());
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'tree', c.base + ROUTE);
}
