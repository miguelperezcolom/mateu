// C27 SplitLayout — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout → Split & master-detail,
// its YAML panel.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/split-and-master-detail';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('drag', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'In YAML'), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(t(page, 'Rooms'), 0.9);
    await s.hold(0.5);
    await s.moveTo(t(page, 'Room 102 — Deluxe'), 0.9);
    await s.untilCue(1, -0.3);
    const box = await page.locator('vaadin-split-layout [part="handle"], [role=separator]').first().boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await s.moveTo({ x, y }, 0.7);
    await s.drag({ x: x - 260, y }, { dur: 1.4 });
    await s.hold(0.6);
    await s.drag({ x: x + 160, y }, { dur: 1.6 });
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'drag', c.base + ROUTE);
}
