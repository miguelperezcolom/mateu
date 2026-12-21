// C4 Checkbox and toggle — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Behaviour → Forms →
// Every basic field type. Read-only: values are toggled, no action button is pressed.
// Renderer-neutral: the checkbox by its label, the toggle by its role (switch) and name.
import { VIEW, waitOn, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/field-types-basic';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Every basic field type'), async (s, page) => {
    const flag = page.getByLabel('Flag', { exact: true }).first();
    const active = page.getByRole('switch', { name: 'Active' }).first();
    await scrollNow(page, page.getByText('All of them', { exact: true }), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 1.0);
    await s.camera(flag, { dur: 1.0, pad: 160, zmax: 1.8 });
    await s.untilCue(1, -0.6);
    await s.click(flag, { dur: 0.6 });
    await waitOn(s, async () => !(await flag.isChecked()), 'Flag unchecked');
    await s.untilCue(2, -0.9);
    await scrollNow(page, active, 300);
    await s.cameraNow(active, { pad: 160, zmax: 1.8 });
    await s.moveTo({ x: 900, y: 450 }, 0.01);
    await s.click(active, { dur: 0.6 });
    await waitOn(s, async () => !(await active.isChecked()), 'Active off');
    await s.untilCue(3, -0.3);
    await s.click(active, { dur: 0.4 });
    await waitOn(s, async () => await active.isChecked(), 'Active on');
    await s.hold(0.4);
    await s.camera('full', { dur: 0.8 });
    await scrollNow(page, flag, 300);
    await s.click(flag, { dur: 0.7 });
    await waitOn(s, async () => await flag.isChecked(), 'Flag checked');
    await s.hold(0.8);
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
