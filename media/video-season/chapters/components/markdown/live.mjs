// C33 Markdown — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Text, Markdown, links & lists:
// the house rules of its YAML panel.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/text';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('rules', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Markdown', 'mateu-markdown')).filter({ hasText: 'House rules' }).first(), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator(mt('Markdown', 'mateu-markdown')).filter({ hasText: 'House rules' }).first(), page.locator(mt('Markdown', 'mateu-markdown')).filter({ hasText: 'House rules' }).first(), 620), { dur: 1.0, pad: 80, zmax: 1.7 });
    await s.moveTo(t(page, 'House rules'), 0.9);
    await s.hold(0.4);
    await s.moveTo(t(page, '14:00'), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(t(page, 'full policy'), 0.9);
    await s.untilCue(2, -0.4);
    await s.moveTo(t(page, 'Restaurant'), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'rules', c.base + ROUTE);
}
