// C39 Bulleted list — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Text, Markdown,
// links & lists, its YAML panel, then its Java one. Nothing is pressed.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/text';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('list', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'Free Wi-Fi in every room'), 170);
    await s.cameraNow(await near(t(page, 'Free Wi-Fi in every room'), t(page, 'Pets welcome under 10 kg'), 250), { pad: 150, zmax: 2.1 });
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(await near(t(page, 'Free Wi-Fi in every room'), t(page, 'Free Wi-Fi in every room'), 200), 0.9);
    await s.hold(0.3);
    await s.moveTo(await near(t(page, 'Pets welcome under 10 kg'), t(page, 'Pets welcome under 10 kg'), 200), 1.4);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'list', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'In Java'), 170);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(t(page, 'Free Wi-Fi'), t(page, 'Pets welcome'), 250), { dur: 1.0, pad: 170, zmax: 1.9 });
    await s.moveTo(await near(t(page, 'Free Wi-Fi'), t(page, 'Free Wi-Fi'), 110), 0.9);
    await s.hold(0.3);
    await s.moveTo(await near(t(page, 'Pets welcome'), t(page, 'Pets welcome'), 110), 1.2);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
