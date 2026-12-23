// C86 Button group — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Actions & navigation → Button, ButtonGroup & split buttons:
// the two groups of its YAML panel, opened, then the Java ones, choosing one (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/actions-and-navigation/button';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// the split "Save" groups (k: 0 the YAML one, 1 the Java one) and the "Export" group, by type and text, so
// every renderer is filmed alike; a group's parts by role (Vaadin draws them as menu items, the React kits
// as buttons) and an entry of the open menu by role
const group = (page, text, k) => page.locator(mt('Button', 'vaadin-menu-bar')).filter({ hasText: text }).nth(k);
// (a group that is a single dropdown is itself the button on some renderers: descendant-or-self)
const part = (g, i) => g.locator('xpath=descendant-or-self::*[self::button or @role="menuitem"]').nth(i);
const entry = (page, label) => page.getByRole('menuitem', { name: label }).last();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('groups', c.open(ROUTE, 'text=Styles, colours'), async (s, page) => {
    await scrollNow(page, group(page, 'Save', 0), 360);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(group(page, 'Save', 0), group(page, 'Save', 0), 420), { dur: 1.0, pad: 170, zmax: 1.7 });
    await s.click(part(group(page, 'Save', 0), 1));
    await s.hold(0.5);
    await s.moveTo(entry(page, 'Save as draft'), 0.6);
    await s.hold(0.8);
    await s.untilCue(1, -0.4);
    await s.press('Escape');
    await s.click(part(group(page, 'Export', 0), 0));
    await s.hold(0.4);
    await s.moveTo(entry(page, 'Excel'), 0.7);
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'groups', c.base + ROUTE);

  await c.shot('press', c.open(ROUTE, 'text=Styles, colours'), async (s, page) => {
    await scrollNow(page, group(page, 'Save', 1), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(part(group(page, 'Save', 1), 1));
    await s.hold(0.5);
    await s.untilCue(1, 0.0);
    await s.click(entry(page, 'Save as draft'));
    await waitOn(s, visible(page.getByText(/Saved as a draft/).filter({ visible: true }).first()), 'page.getByText(/Saved as a draft/).filter({ visible: true }).first()');
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'press', c.base + ROUTE);
}
