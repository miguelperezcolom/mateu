// C49 Tooltip — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Card, Details, Tooltip & Popover,
// its YAML panel, then its Java one. Only the pointer moves.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/card';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('hover', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByText(/^City tax/).filter({ visible: true }).first(), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.getByText(/^City tax/).filter({ visible: true }).first(), t(page, 'Hover me')], { dur: 1.0, pad: 170, zmax: 1.9 });
    await s.untilCue(1, -0.6);
    await s.moveTo(page.getByText(/^City tax/).filter({ visible: true }).first(), 0.8);
    await s.hold(1.5);
    // the film's clock runs frame by frame: the tooltip's delay passes while it holds
    await page.getByText('Charged per person and night, collected at check-in', { exact: true }).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 5000 });
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'hover', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByText(/^City tax/).nth(1), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.getByText(/^City tax/).nth(1), page.getByRole('button', { name: 'Opening hours' }).nth(1)], { dur: 1.0, pad: 190, zmax: 1.9 });
    await s.moveTo(page.getByText(/^City tax/).nth(1), 0.8);
    await s.hold(1.5);
    await page.getByText('Per person and night', { exact: true }).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 5000 });
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
