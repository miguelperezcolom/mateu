// C48 Details — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Card, Details, Tooltip & Popover,
// its YAML panel, opening and closing the cancellation policy.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/card';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('closed', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'Cancellation policy (click to expand)'), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(t(page, 'Cancellation policy (click to expand)'), t(page, 'Opening hours'), 480), { dur: 1.0, pad: 170, zmax: 1.7 });
    await s.moveTo(await near(t(page, 'Cancellation policy (click to expand)'), t(page, 'Cancellation policy (click to expand)'), 250), 0.9);
    await s.hold(2.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'closed', c.base + ROUTE);

  await c.shot('opened', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'Cancellation policy (click to expand)'), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.0);
    await s.camera(await near(t(page, 'Cancellation policy (click to expand)'), t(page, 'Opening hours'), 480), { dur: 1.0, pad: 170, zmax: 1.7 });
    await s.moveTo(await near(t(page, 'Cancellation policy (click to expand)'), t(page, 'Cancellation policy (click to expand)'), 250), 0.9);
    await s.untilCue(0, 1.0);
    await s.click(await near(t(page, 'Cancellation policy (click to expand)'), t(page, 'Cancellation policy (click to expand)'), 250));
    await t(page, 'Free until 48 h before arrival; after that, the first night is charged.').waitFor({ state: 'visible', timeout: 5000 });
    await s.untilCue(1, -0.2);
    await s.moveTo(await near(t(page, 'Free until 48 h before arrival; after that, the first night is charged.'), t(page, 'Free until 48 h before arrival; after that, the first night is charged.'), 420), 0.8);
    await s.untilCue(2, 0.3);
    await s.click(await near(t(page, 'Cancellation policy (click to expand)'), t(page, 'Cancellation policy (click to expand)'), 250));
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'opened', c.base + ROUTE);
}
