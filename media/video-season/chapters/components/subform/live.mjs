// C13 Subforms — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Behaviour → Forms → Nested forms &
// @Inline. No action button is pressed (Validate, Clear, Save): the cursor only points at them.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/nested-forms';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Nested forms & @Inline'), async (s, page) => {
    const field = (l) => page.getByLabel(l, { exact: true }).first();
    await scrollNow(page, page.getByText('A customer with nested parts', { exact: true }), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 0.2);
    await s.camera([page.getByText('Contact', { exact: true }).first(), field('Phone')], { dur: 1.0, pad: 70, zmax: 1.5 });
    await s.moveTo(page.getByText('Contact', { exact: true }).first(), 0.8);
    await s.untilCue(1, -0.4);
    await s.camera([page.getByText('Billing address', { exact: true }).first(), field('City')], { dur: 1.0, pad: 70, zmax: 1.5 });
    await s.moveTo(field('Street'), 0.8);
    await s.untilCue(2, -0.4);
    await s.moveTo(page.getByRole('button', { name: 'Validate' }).first(), 0.8);
    await s.hold(0.8);
    await s.moveTo(page.getByRole('button', { name: 'Clear' }).first(), 0.8);
    await s.hold(1.0);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
