// C90 Directory — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Actions & navigation → MenuBar, ContextMenu & Directory:
// the two sections of its YAML panel, then going to the Gantt entry from it.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/actions-and-navigation/menus';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('links', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByText('A Directory — sections of links, for a landing page:', { exact: true }), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(t(page, 'Visualise'), t(page, 'Org chart'), 420), { dur: 1.0, pad: 110, zmax: 1.9 });
    await s.moveTo(t(page, 'Visualise'), 0.9);
    await s.hold(0.3);
    await s.moveTo(t(page, 'Org chart'), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(t(page, 'Matrix grid'), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'links', c.base + ROUTE);

  await c.shot('go', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByText('A Directory — sections of links, for a landing page:', { exact: true }), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.getByText('Gantt', { exact: true }).nth(0));
    await page.locator(mt('Gantt', 'mateu-gantt')).first().waitFor({ timeout: 15000 });
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'go', c.base + ROUTE);
}
