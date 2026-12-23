// C35 Image — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Images, icons,
// avatars & badges, its YAML panel, then its Java one. Nothing is pressed.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/media-and-badges';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('picture', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByAltText('The hotel on the bay at noon', { exact: true }).first(), 160);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.getByAltText('The hotel on the bay at noon', { exact: true }).first(), { dur: 1.0, pad: 130, zmax: 1.8 });
    await s.moveTo(page.getByAltText('The hotel on the bay at noon', { exact: true }).first(), 0.9);
    await s.untilCue(1, -0.3);
    const b = await page.getByAltText('The hotel on the bay at noon', { exact: true }).first().boundingBox();
    await s.moveTo({ x: b.x + b.width - 6, y: b.y + 8 }, 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'picture', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByAltText('The hotel on the bay', { exact: true }).first(), 170);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.getByAltText('The hotel on the bay', { exact: true }).first(), { dur: 1.0, pad: 170, zmax: 1.7 });
    await s.moveTo(page.getByAltText('The hotel on the bay', { exact: true }).first(), 0.9);
    await s.hold(2.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
