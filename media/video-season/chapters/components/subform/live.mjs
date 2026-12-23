// C13 Subforms — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Behaviour → Forms → Nested forms &
// @Inline. No action button is pressed (Validate, Clear, Save): the cursor only points at them.
import { VIEW, scrollNow, scrollTo, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/nested-forms';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Nested forms & @Inline'), async (s, page) => {
    const field = (l) => page.getByLabel(l, { exact: true }).first();
    // the section's title (the page's intro also says "Billing address", in its text)
    const billing = page.getByRole('heading', { name: 'Billing address', exact: true }).first();
    await scrollNow(page, page.getByText('A customer with nested parts', { exact: true }), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 0.2);
    await s.camera([page.getByText('Contact', { exact: true }).filter({ visible: true }).first(), field('Phone')], { dur: 1.0, pad: 70, zmax: 1.5 });
    await s.moveTo(page.getByText('Contact', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.untilCue(1, -0.4);
    await s.camera([billing, field('City')], { dur: 1.0, pad: 70, zmax: 1.5 });
    await s.moveTo(field('Street'), 0.8);
    await s.untilCue(2, -0.4);
    await s.moveTo(page.getByRole('button', { name: 'Validate' }).first(), 0.8);
    await s.hold(0.6);
    // Clear sits under the address fields, below the first screen: bring the whole section into view
    await scrollTo(s, page, billing, { top: 160, dur: 0.8 });
    await s.camera([billing, page.getByRole('button', { name: 'Clear' }).first()], { dur: 0.8, pad: 70, zmax: 1.5 });
    await s.moveTo(page.getByRole('button', { name: 'Clear' }).first(), 0.8);
    await s.hold(1.0);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
