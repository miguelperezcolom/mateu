// C9 Tree select — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Behaviour → Forms → Tree
// selects. Go is not pressed. The tree rows are found by their text.
import { VIEW, waitOn, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/stereotype-tree-select';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Tree selects'), async (s, page) => {
    // the two fields by their label, their trees by role: Vaadin draws a grid with tree toggles, the React
    // kits and Redwood a tree of treeitems
    const field = (label) => page.locator(mt('FormField', 'mateu-field')).filter({ hasText: label }).first();
    const region = field('Region').getByRole('button').first();
    const island = field('Island').getByRole('button').first();
    const toggle = (t) => page.locator('vaadin-grid-tree-toggle').filter({ hasText: t }).or(page.getByRole('treeitem', { name: new RegExp(`^\\s*${t}`) })).first();
    const row = (t) => page.locator('vaadin-grid-cell-content').filter({ hasText: new RegExp(`^\\s*${t}\\s*$`) }).or(page.getByRole('treeitem', { name: t, exact: true })).first();
    await scrollNow(page, page.getByText('Pick a destination', { exact: true }), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(region, { dur: 0.8 });
    await waitOn(s, async () => await toggle('Spain').isVisible(), 'the tree open');
    await s.camera([region, toggle('Portugal')], { dur: 0.8, pad: 90, zmax: 1.4 });
    await s.untilCue(1, -0.5);
    await s.click(toggle('Spain'), { dur: 0.7 });
    await waitOn(s, async () => await row('Balearic Islands').isVisible(), 'Spain expanded');
    await s.click(row('Balearic Islands'), { dur: 0.8 });
    await waitOn(s, async () => /Balearic Islands/.test(await region.textContent()), 'Region = Balearic Islands');
    await s.hold(0.4);
    await s.untilCue(2, -0.5);
    await s.click(island, { dur: 0.7 });
    await waitOn(s, async () => await toggle('Portugal').isVisible(), 'the second tree open');
    await s.camera([island, toggle('Portugal')], { dur: 0.7, pad: 90, zmax: 1.4 });
    await s.click(toggle('Portugal'), { dur: 0.7 });
    await waitOn(s, async () => await row('Madeira').isVisible(), 'Portugal expanded');
    await s.click(row('Madeira'), { dur: 0.7 });
    await waitOn(s, async () => /Madeira/.test(await island.textContent()), 'Island = Madeira');
    await s.hold(1.0);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
