// C34 Anchor — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Text, Markdown, links & lists,
// its YAML panel, then its Java one. No link is followed: they leave the Explorer.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/text';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('links', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByRole('link', { name: 'mateu.io (same tab)' }).first(), 130);
    await s.cameraNow([page.getByRole('link', { name: 'mateu.io (same tab)' }).first(), page.getByRole('link', { name: 'mateu.io (new tab)' }).first()], { pad: 150, zmax: 2.2 });
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.getByRole('link', { name: 'mateu.io (same tab)' }).first(), 0.9);
    await s.hold(0.6);
    await s.untilCue(1, -0.3);
    await s.moveTo(page.getByRole('link', { name: 'mateu.io (new tab)' }).first(), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'links', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'In Java'), 170);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.getByRole('link', { name: 'Read the house rules' }).first(), t(page, 'Pets welcome'), 260), { dur: 1.0, pad: 170, zmax: 1.9 });
    await s.moveTo(page.getByRole('link', { name: 'Read the house rules' }).first(), 0.9);
    await s.hold(2.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
