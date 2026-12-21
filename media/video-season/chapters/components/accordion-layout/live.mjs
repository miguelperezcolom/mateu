// C17 Accordion layout — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout →
// Tabs, accordions & carousel (the YAML example). Panels are found by their heading text.
import { VIEW, waitOn, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/tabs-and-accordions';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Tabs, accordions & carousel'), async (s, page) => {
    const panel = (t) => page.locator('vaadin-accordion-panel').filter({ hasText: t }).first();
    const heading = (t) => page.locator('vaadin-accordion-heading').filter({ hasText: t }).first();
    await scrollNow(page, page.getByText('In YAML', { exact: true }).first(), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.camera([heading('Breakfast'), heading('Spa')], { dur: 1.0, pad: 80, zmax: 1.6 });
    await s.moveTo(heading('Breakfast'), 0.8);
    await s.untilCue(1, -0.5);
    await s.click(heading('Parking'), { dur: 0.7 });
    await waitOn(s, async () => await panel('Parking').evaluate((e) => e.opened) && !(await panel('Breakfast').evaluate((e) => e.opened)), 'Parking open, Breakfast closed');
    await s.hold(0.6);
    await s.untilCue(2, -0.4);
    await s.click(heading('Spa'), { dur: 0.8 });
    await s.hold(0.4);
    if (await panel('Spa').evaluate((e) => e.opened)) throw new Error('the disabled Spa panel opened');
    await s.hold(1.0);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
