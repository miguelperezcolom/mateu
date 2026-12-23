// C10 File and image upload — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Behaviour → Forms →
// Signatures, photos, images & files (second example). Save is not pressed. The picture is the Explorer's own
// bay.svg; the datasheet is datasheet.txt beside this script.
import { fileURLToPath } from 'node:url';
import { VIEW, waitOn, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/capture-and-images';
const DATASHEET = fileURLToPath(new URL('./datasheet.txt', import.meta.url));

export async function run(c) {
  const picture = `${c.repo}/demo/demo-explorer/src/main/resources/static/explorer/components/media-and-badges/bay.svg`;
  await c.shot('live', c.open(ROUTE, 'text=Signatures, photos, images & files'), async (s, page) => {
    const pictureField = page.getByRole('group', { name: 'Picture' }).first();
    const upload = page.getByRole('button', { name: 'Upload' }).first();
    const choose = page.getByText('Choose file', { exact: true }).filter({ visible: true }).first();
    await scrollNow(page, page.getByText('Upload — image and file', { exact: true }), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 0.2);
    await s.camera(pictureField, { dur: 1.0, pad: 120, zmax: 1.5 });
    await s.untilCue(1, -0.9);
    const chooser = page.waitForEvent('filechooser');
    await s.click(upload, { dur: 0.7 });
    await (await chooser).setFiles(picture);
    await waitOn(s, async () => await page.getByRole('button', { name: 'Replace' }).first().isVisible(), 'the picture shown');
    await s.camera(pictureField, { dur: 0.6, pad: 90, zmax: 1.5 });
    await s.hold(0.8);
    await s.untilCue(2, -0.9);
    await s.camera(choose, { dur: 0.8, pad: 200, zmax: 1.5 });
    const chooser2 = page.waitForEvent('filechooser');
    await s.click(choose, { dur: 0.7 });
    await (await chooser2).setFiles(DATASHEET);
    await waitOn(s, async () => await page.getByText('datasheet.txt', { exact: true }).filter({ visible: true }).first().isVisible(), 'the datasheet named');
    await s.untilCue(3, -0.4);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
