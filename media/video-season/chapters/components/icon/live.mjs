// C36 Icon — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Images, icons,
// avatars & badges, its YAML panel, then its Java one. Nothing is pressed.
import { VIEW, scrollNow, setOrigin, mt, stampedPage } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/media-and-badges';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('row', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    // the YAML panel's row: the first and the fifth Icon (before 3.4 the shell's two icons come first)
    const k = (await stampedPage(page)) ? 0 : 2;
    await scrollNow(page, page.locator(mt('Icon', 'vaadin-icon')).nth(k), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('Icon', 'vaadin-icon')).nth(k), page.locator(mt('Icon', 'vaadin-icon')).nth(k + 4)], { dur: 1.0, pad: 150, zmax: 2.4 });
    await s.moveTo(page.locator(mt('Icon', 'vaadin-icon')).nth(k), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('Icon', 'vaadin-icon')).nth(k + 4), 2.0);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'row', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByAltText('The hotel on the bay', { exact: true }).first(), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    // the Java panel's two icons: the first drawn below its picture
    const y0 = (await page.getByAltText('The hotel on the bay', { exact: true }).first().boundingBox()).y;
    const below = [];
    for (const icon of await page.locator(mt('Icon', 'vaadin-icon')).all()) { const b = await icon.boundingBox(); if (b && b.y > y0) below.push(icon); }
    const [key, suitcase] = below;
    await s.untilCue(0, 0.4);
    await s.camera([key, suitcase], { dur: 1.0, pad: 150, zmax: 2.0 });
    await s.moveTo(key, 0.9);
    await s.hold(0.6);
    await s.moveTo(suitcase, 0.6);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
