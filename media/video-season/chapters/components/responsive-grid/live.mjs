// C25 ResponsiveGrid — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout → Responsive grid & named areas,
// its YAML panel.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/responsive-grid';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('tracks', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'Tracks: fixed 10rem · fill · hug'), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.3);
    await s.camera([t(page, 'Tracks: fixed 10rem · fill · hug'), t(page, 'Gold member')], { dur: 1.0, pad: 90, zmax: 1.35 });
    await s.moveTo(t(page, 'Lucía Fernández — returning guest, 7 stays since 2021, prefers a high floor.'), 0.9);
    await s.hold(0.8);
    await s.moveTo(t(page, 'Gold member'), 1.0);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'tracks', c.base + ROUTE);

  await c.shot('areas', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'Main, aside and footer'), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.3);
    await s.moveTo(t(page, 'Main area — the content of the page.'), 0.9);
    await s.hold(0.4);
    await s.moveTo(t(page, 'Upgrade available'), 1.0);
    await s.untilCue(1, -0.3);
    await s.moveTo(t(page, 'Footer area — totals, legal text, links.'), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'areas', c.base + ROUTE);
}
