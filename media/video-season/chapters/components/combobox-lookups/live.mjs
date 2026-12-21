// C6 Combo box and lookups — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Behaviour → Forms →
// Lookups (foreign keys). Book is not pressed. Renderer-neutral: the field by its label, options by role.
import { VIEW, waitOn, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/stereotype-lookup';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Lookups (foreign keys)'), async (s, page) => {
    const guest = page.getByLabel('Guest id', { exact: true }).first();
    await scrollNow(page, page.getByText('A guest lookup', { exact: true }), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(guest, { dur: 1.0, pad: 170, zmax: 1.5 });
    await s.moveTo(guest, 0.9);
    await s.untilCue(1, -0.5);
    await s.click(guest, { dur: 0.4 });
    await s.press('ControlOrMeta+A');
    await s.type('gr');
    const grace = page.getByRole('option', { name: 'Grace Hopper' }).first();
    await waitOn(s, async () => (await grace.count()) > 0 && (await grace.isVisible()), 'Grace Hopper offered');
    await s.camera([guest, grace], { dur: 0.8, pad: 140, zmax: 1.5 });
    await s.untilCue(2, -0.4);
    await s.click(grace, { dur: 0.8 });
    await waitOn(s, async () => (await guest.inputValue()) === 'Grace Hopper', 'Grace Hopper picked');
    await s.hold(1.4);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
