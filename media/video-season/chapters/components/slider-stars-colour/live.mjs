// C7 Slider, stars and colour — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Behaviour →
// Forms → Every basic field type. Read-only: values are changed, no action button is pressed.
// The browser's own colour dialog is not opened (the OS draws it, outside the page).
import { VIEW, waitOn, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/field-types-basic';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Every basic field type'), async (s, page) => {
    // the Rating field: a named group on Vaadin; on the React kits a field whose radiogroup has no name of its own
    const rating = page.getByRole('group', { name: 'Rating' }).or(page.locator('[data-mateu-type="FormField"]').filter({ hasText: /^\s*Rating/ }).filter({ has: page.getByRole('radiogroup') })).first();
    const stars = rating.locator('vaadin-icon, [role=radio]');
    const volume = page.getByRole('slider', { name: 'Volume' }).first();
    const colour = page.getByLabel('Colour', { exact: true }).last();
    await scrollNow(page, rating, 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 0.6);
    await s.camera(rating, { dur: 1.0, pad: 160, zmax: 1.8 });
    await s.untilCue(1, -0.6);
    await s.click(stars.nth(4), { dur: 0.7 });
    await s.hold(0.6);
    await s.untilCue(2, -0.9);
    await s.camera(volume, { dur: 0.9, pad: 170, zmax: 1.8 });
    const vb = await volume.boundingBox();
    await s.moveTo({ x: vb.x + vb.width * 0.3, y: vb.y + vb.height / 2 }, 0.6);
    await s.drag({ x: vb.x + vb.width * 0.85, y: vb.y + vb.height / 2 }, { dur: 1.2 });
    await waitOn(s, async () => Number(await volume.inputValue()) > 70, 'Volume dragged up');
    await s.untilCue(3, -0.4);
    await s.camera(colour, { dur: 0.9, pad: 170, zmax: 1.8 });
    await s.moveTo(colour, 0.8);
    await s.hold(1.4);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
