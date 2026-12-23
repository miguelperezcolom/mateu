// C11 Signature and photo capture — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Behaviour →
// Forms → Signatures, photos, images & files (first example). Confirm is not pressed; Take photo is not pressed
// (the recording browser has no camera).
import { VIEW, waitOn, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/capture-and-images';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Signatures, photos, images & files'), async (s, page) => {
    const sigField = page.getByRole('group', { name: 'Signature' }).first();
    const pad = page.locator('mateu-signature-pad canvas, canvas[aria-label^="Signature"]').first();
    const accept = page.getByRole('button', { name: 'Accept' }).first();
    const photo = page.getByRole('group', { name: 'Photo' }).first();
    await scrollNow(page, page.getByText('Capture — signature and photo', { exact: true }), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 0.2);
    await s.camera(sigField, { dur: 1.0, pad: 110, zmax: 1.6 });
    await s.untilCue(1, -0.6);
    const b = await pad.boundingBox();
    const at = (fx, fy) => ({ x: b.x + b.width * fx, y: b.y + b.height * fy });
    // a hand-written "M.R." in three strokes
    await s.moveTo(at(0.12, 0.72), 0.6);
    await s.drag(at(0.2, 0.25), { dur: 0.35 });
    await s.moveTo(at(0.2, 0.25), 0.01);
    await s.drag(at(0.3, 0.6), { dur: 0.3 });
    await s.moveTo(at(0.3, 0.6), 0.01);
    await s.drag(at(0.4, 0.25), { dur: 0.3 });
    await s.moveTo(at(0.4, 0.25), 0.01);
    await s.drag(at(0.48, 0.74), { dur: 0.35 });
    await s.moveTo(at(0.56, 0.72), 0.3);
    await s.drag(at(0.62, 0.3), { dur: 0.35 });
    await s.moveTo(at(0.62, 0.3), 0.01);
    await s.drag(at(0.78, 0.4), { dur: 0.3 });
    await s.moveTo(at(0.78, 0.4), 0.01);
    await s.drag(at(0.64, 0.52), { dur: 0.3 });
    await s.moveTo(at(0.64, 0.52), 0.01);
    await s.drag(at(0.84, 0.76), { dur: 0.35 });
    await waitOn(s, async () => await accept.isEnabled(), 'Accept enabled');
    await s.click(accept, { dur: 0.7 });
    await waitOn(s, async () => await page.getByRole('button', { name: 'Sign again' }).first().isVisible(), 'the signature accepted');
    await s.untilCue(2, -0.2);
    await s.moveTo(page.getByRole('button', { name: 'Sign again' }).first(), 0.8);
    await s.untilCue(3, -0.6);
    await s.camera(photo, { dur: 0.9, pad: 110, zmax: 1.6 });
    await s.moveTo(page.getByRole('button', { name: /Take (a )?photo/ }).first(), 0.9);
    await s.hold(1.2);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
