// C47 Hero section — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Entity header & hero, the
// heroes of its YAML panel, then the Java one, pressing Book the offer (it only returns a message).
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/headers';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('tone', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByText('Stay three nights, pay two', { exact: true }).filter({ visible: true }).first(), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(t(page, 'Winter 2026'), 0.9);
    await s.hold(0.4);
    await s.moveTo(page.getByText('Stay three nights, pay two', { exact: true }).filter({ visible: true }).first(), 0.7);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.getByRole('button', { name: 'See the offer', exact: true }).first(), 0.8);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'tone', c.base + ROUTE);

  await c.shot('photo', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'Grand Hotel Mirador'), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(t(page, 'Grand Hotel Mirador'), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo({ x: 1150, y: 430 }, 1.0);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'photo', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByRole('button', { name: 'Book the offer', exact: true }).first(), 520);
    await s.cameraNow('full');
    await s.moveTo({ x: 1100, y: 740 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.getByRole('button', { name: 'Book the offer', exact: true }).first(), 0.9);
    await s.untilCue(1, 0.9);
    await s.click(page.getByRole('button', { name: 'Book the offer', exact: true }).first());
    await page.getByText('Offer 3x2 added to the booking').filter({ visible: true }).first().waitFor({ timeout: 5000 });
    await s.moveTo({ x: 1180, y: 700 }, 0.8);
    await s.hold(2.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
