// C26 Scroller — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout → Stacks & boxes,
// its YAML panel.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/stacks';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('list', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'Scroller — a long list in a 9rem viewport'), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([t(page, 'Scroller — a long list in a 9rem viewport'), t(page, '106 — Standard, clean')], { dur: 1.0, pad: 90, zmax: 1.5 });
    await s.moveTo(t(page, '103 — Deluxe, dirty'), 0.9);
    await s.untilCue(1, 0.5);
    for (let i = 0; i < 22; i++) { await page.mouse.wheel(0, 4); await s.hold(0.09); } // 88 px: the list ends at 92, past it the page would move
    await s.hold(2.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'list', c.base + ROUTE);
}
