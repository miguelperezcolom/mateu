// C1 Text fields — what is filmed: the Mateu Explorer (demo/demo-explorer on Mateu 3.1.2), entry
// Behaviour → Forms → Every basic field type. Read-only: values are typed, no action button is pressed.
// Renderer-neutral: fields are found by their accessible label, so the same script films every renderer.
import { VIEW, waitOn, visible, scrollNow, scrollTo, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/field-types-basic';

export async function run(c) {
  const url = c.base + ROUTE;
  const field = (page, label) => page.getByLabel(label, { exact: true }).first();

  await c.shot('text', c.open(ROUTE, 'text=Every basic field type'), async (s, page) => {
    await s.cameraNow('full');
    await s.moveTo({ x: 1000, y: 520 }, 0.01);
    await s.untilCue(1, -0.9);
    await scrollTo(s, page, page.getByText('All of them', { exact: true }), { top: 110, dur: 1.2 });
    await s.camera(field(page, 'Text'), { dur: 1.0, pad: 140, zmax: 1.6 });
    await s.moveTo(field(page, 'Text'), 0.9);
    await s.untilCue(2, -0.2);
    await s.click(field(page, 'Text'), { dur: 0.3 });
    await s.press('ControlOrMeta+A');
    await s.type('Hello, Mateu');
    await s.hold(1.0);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'text', url);

  await c.shot('stereo', c.open(ROUTE, 'text=Every basic field type'), async (s, page) => {
    await scrollNow(page, field(page, 'Email'), 160);
    await s.cameraNow('full');
    await s.moveTo({ x: 1000, y: 600 }, 0.01);
    await s.untilCue(1, -0.4);
    await s.camera(field(page, 'Email'), { dur: 0.9, pad: 150, zmax: 1.5 });
    await s.moveTo(field(page, 'Email'), 0.8);
    await s.untilCue(2, -0.4);
    await s.camera(field(page, 'Password'), { dur: 0.9, pad: 150, zmax: 1.5 });
    await s.moveTo(field(page, 'Password'), 0.7);
    await s.hold(0.8);
    const reveal = page.getByRole('button', { name: /show password|reveal/i }).first();
    await s.click(reveal, { dur: 0.6 });
    await waitOn(s, async () => (await field(page, 'Password').getAttribute('type')) === 'text', 'the password shown');
    await s.untilCue(3, -0.4);
    await s.camera(field(page, 'Notes'), { dur: 0.9, pad: 120, zmax: 1.6 });
    await s.click(field(page, 'Notes'), { dur: 0.7 });
    await s.press('ControlOrMeta+End');
    await s.press('Enter');
    await s.type('and one more');
    await s.untilCue(4, -0.4);
    await s.camera(field(page, 'Website'), { dur: 0.9, pad: 150, zmax: 1.5 });
    const box = await field(page, 'Website').boundingBox();
    await s.moveTo({ x: box.x + box.width + 4, y: box.y + box.height / 2 }, 0.9);   // the open-link button at the end of the field
    await s.hold(1.4);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'stereo', url);
}
