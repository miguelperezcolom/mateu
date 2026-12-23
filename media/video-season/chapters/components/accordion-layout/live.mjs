// C17 Accordion layout — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout →
// Tabs, accordions & carousel (the YAML example). Panels are found by their heading text.
import { VIEW, waitOn, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/tabs-and-accordions';

// an accordion's panel as each renderer draws it (the panels are drawn by their AccordionLayout, so they
// carry no data-mateu-type of their own): Vaadin, Redwood, Primer, UI5, SLDS
const PANELS = 'vaadin-accordion-panel, oj-collapsible, details, ui5-panel, .slds-accordion__section';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Tabs, accordions & carousel'), async (s, page) => {
    const panel = (t) => page.locator(PANELS).filter({ hasText: t }).first();
    const heading = (t) => panel(t).getByText(t).filter({ visible: true }).first();
    await scrollNow(page, page.getByText('In YAML', { exact: true }).filter({ visible: true }).first(), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.camera([heading('Breakfast'), heading('Spa')], { dur: 1.0, pad: 80, zmax: 1.6 });
    await s.moveTo(heading('Breakfast'), 0.8);
    await s.untilCue(1, -0.5);
    await s.click(heading('Parking'), { dur: 0.7 });
    // open, as each renderer says it: Vaadin `opened`, <details> `open`, UI5 `!collapsed`, JET `expanded`, SLDS a class
    const isOpen = (t) => panel(t).evaluate((e) => !!(e.opened ?? e.open ?? (e.collapsed === undefined ? undefined : !e.collapsed) ?? e.expanded ?? e.classList.contains('slds-is-open')));
    await waitOn(s, async () => await isOpen('Parking') && !(await isOpen('Breakfast')), 'Parking open, Breakfast closed');
    await s.hold(0.6);
    await s.untilCue(2, -0.4);
    await s.click(heading('Spa'), { dur: 0.8 });
    await s.hold(0.4);
    if (await isOpen('Spa')) throw new Error('the disabled Spa panel opened');
    await s.hold(1.0);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
