// C99 Virtual list — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Listings & data → VirtualList: the 2,000 rows of its Java panel, scrolled with the wheel.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/listings-and-data/virtual-list';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('rows', c.open(ROUTE, 'text=ACC-202600002'), async (s, page) => {
    await scrollNow(page, page.locator(mt('VirtualList', 'vaadin-virtual-list')).first(), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('VirtualList', 'vaadin-virtual-list')).first(), { dur: 1.0, pad: 40, zmax: 1.3 });
    await s.moveTo(page.locator(mt('VirtualList', 'vaadin-virtual-list')).first(), 0.9);
    await s.hold(0.8);
    await s.untilCue(1, -0.4);
    await page.mouse.wheel(0, 700); await page.waitForTimeout(250);
    await page.mouse.wheel(0, 700); await page.waitForTimeout(250);
    await page.mouse.wheel(0, 700); await page.waitForTimeout(250);
    await page.mouse.wheel(0, 700); await page.waitForTimeout(250);
    await page.mouse.wheel(0, 700); await page.waitForTimeout(250);
    await page.mouse.wheel(0, 700); await page.waitForTimeout(250);
    await s.hold(2.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'rows', c.base + ROUTE);
}
