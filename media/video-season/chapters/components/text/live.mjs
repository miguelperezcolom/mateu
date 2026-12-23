// C32 Text — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Text, Markdown, links & lists,
// its YAML panel. Nothing is pressed.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/text';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('headings', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'A heading (h4)'), 256);
    await s.cameraNow(await near(t(page, 'Grand Hotel Mirador'), t(page, 'A paragraph: 120 rooms over the bay, ten minutes from the old town.'), 520), { pad: 90, zmax: 1.75 });
    await s.moveTo({ x: 1100, y: 420 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(await near(t(page, 'Grand Hotel Mirador'), t(page, 'Grand Hotel Mirador'), 200), 0.9);
    await s.hold(0.5);
    await s.moveTo(await near(t(page, 'A heading (h4)'), t(page, 'A heading (h4)'), 140), 0.8);
    await s.untilCue(1, -0.3);
    await s.moveTo(await near(t(page, 'A paragraph: 120 rooms over the bay, ten minutes from the old town.'), t(page, 'A paragraph: 120 rooms over the bay, ten minutes from the old town.'), 480), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'headings', c.base + ROUTE);

  await c.shot('sizes', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'xl'), 690);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([t(page, 'xl'), t(page, 'bold italic')], { dur: 1.0, pad: 110, zmax: 2.2 });
    await s.moveTo(t(page, 'xl'), 0.9);
    await s.hold(0.2);
    await s.moveTo(t(page, 'xs'), 1.6);
    await s.untilCue(1, -0.3);
    await s.moveTo(t(page, 'bold'), 0.8);
    await s.hold(0.4);
    await s.moveTo(t(page, 'bold italic'), 1.0);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'sizes', c.base + ROUTE);
}
