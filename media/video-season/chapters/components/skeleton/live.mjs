// C44 Skeleton — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Notices, callouts & empty
// states, its YAML panel. Nothing is pressed.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/notices';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('first', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Skeleton', 'mateu-skeleton')).nth(0), 220);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('Skeleton', 'mateu-skeleton')).nth(0), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('Skeleton', 'mateu-skeleton')).nth(1), 0.9);
    await s.hold(2.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'first', c.base + ROUTE);

  await c.shot('second', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Skeleton', 'mateu-skeleton')).nth(2), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('Skeleton', 'mateu-skeleton')).nth(2), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('Skeleton', 'mateu-skeleton')).nth(3), 0.9);
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'second', c.base + ROUTE);
}
