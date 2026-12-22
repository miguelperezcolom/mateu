// C19 Carousel layout — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout → Tabs,
// accordions & carousel (the carousel of the YAML example). Controls by their accessible names.
import { VIEW, waitOn, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/tabs-and-accordions';
const SLIDE = ['Slide 1 — Welcome drink at the lobby bar.', 'Slide 2 — 20% off at the spa this week.', 'Slide 3 — The pool closes at 19:00 today.'];

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Tabs, accordions & carousel'), async (s, page) => {
    const slide = (i) => page.getByText(SLIDE[i], { exact: true }).first();
    const shown = async (i) => { const b = await slide(i).boundingBox(); const p = await page.getByRole('button', { name: 'Previous' }).first().boundingBox(); return b && p && b.x > p.x && b.x < p.x + 1200 && await slide(i).isVisible(); };
    const next = page.getByRole('button', { name: 'Next' }).first();
    const prev = page.getByRole('button', { name: 'Previous' }).first();
    const dot = (i) => page.getByRole('button', { name: `${i} / 3` }).first();
    await scrollNow(page, page.locator('vaadin-accordion-panel, oj-collapsible, details, ui5-panel, .slds-accordion__section').filter({ hasText: 'Spa' }).first(), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.camera([prev, next, dot(3)], { dur: 1.0, pad: 60, zmax: 1.5 });
    await s.untilCue(1, -0.5);
    await s.click(next, { dur: 0.7 });
    await waitOn(s, () => shown(1), 'slide 2');
    await s.hold(0.6);
    await s.untilCue(2, -0.5);
    await s.click(dot(3), { dur: 0.7 });
    await waitOn(s, () => shown(2), 'slide 3');
    await s.hold(0.6);
    await s.untilCue(3, -0.5);
    await s.click(next, { dur: 0.7 });
    await waitOn(s, () => shown(0), 'slide 1 again');
    await s.hold(1.0);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
