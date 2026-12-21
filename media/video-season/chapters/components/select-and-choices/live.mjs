// C5 Select, radio buttons and multi-choice — what is filmed: the Mateu Explorer (demo/demo-explorer on Mateu
// 3.1.2), entry Behaviour → Forms → Choices & enum labels. Choices are made; Save is NOT pressed.
// Renderer-neutral: fields by accessible role and name. NOTE (product bug, recorded around): on Vaadin the page
// opens scrolled down to the pre-selected list box; the script puts the form at the top before filming.
import { VIEW, waitOn, visible, scrollNow, scrollTo, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/stereotype-choices';

export async function run(c) {
  const url = c.base + ROUTE;
  const formTitle = (page) => page.getByText('Room preferences', { exact: true }).last();

  await c.shot('single', c.open(ROUTE, 'text=Choices & enum labels'), async (s, page) => {
    await scrollNow(page, formTitle(page), 130);
    await s.cameraNow('full');
    await s.moveTo({ x: 1000, y: 560 }, 0.01);
    await s.untilCue(1, -0.3);
    const bed = page.getByRole('radiogroup', { name: 'Bed' }).first();
    await s.camera(bed, { dur: 0.9, pad: 160, zmax: 1.5 });
    await s.click(page.getByRole('radio', { name: 'Twin beds' }).first(), { dur: 0.8 });
    await s.hold(0.8);
    await s.untilCue(2, -0.3);
    await s.camera('full', { dur: 0.9 });
    const floor = page.getByLabel('Floor', { exact: true }).first();
    await s.click(floor, { dur: 0.8 });
    const pent = page.getByRole('option', { name: 'Penthouse ✨' }).first();
    await waitOn(s, visible(pent), 'the floor options');
    await s.hold(2.2);
    await s.click(pent, { dur: 0.9 });
    await s.settleFrames(10);
    await s.untilCue(3, -0.3);
    const second = page.getByRole('radio', { name: 'Second' }).first();
    await s.camera(second, { dur: 0.9, pad: 220, zmax: 1.4 });
    await s.click(second, { dur: 0.8 });
    await s.hold(1.0);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'single', url);

  await c.shot('multi', c.open(ROUTE, 'text=Choices & enum labels'), async (s, page) => {
    const extras = page.getByRole('group', { name: 'Extras', exact: true }).first();
    await scrollNow(page, extras, 140);
    await s.cameraNow('full');
    await s.moveTo({ x: 1000, y: 600 }, 0.01);
    await s.hold(0.6);
    await s.click(extras.getByText('Late check out', { exact: true }), { dur: 0.8 });
    await s.click(extras.getByText('Airport transfer', { exact: true }), { dur: 0.7 });
    await s.untilCue(1, -0.3);
    const asBoxes = page.getByRole('group', { name: 'Extras as checkboxes', exact: true }).first();
    await s.moveTo(asBoxes.getByText('Baby cot', { exact: true }), 0.9);
    await s.click(null);
    await s.untilCue(2, -0.6);
    const list = page.getByRole('listbox').first();
    await scrollTo(s, page, list, { top: 420, dur: 1.0 });
    await s.camera(list, { dur: 0.9, pad: 160, zmax: 1.4 });
    await s.click(list.getByRole('option', { name: 'Double' }), { dur: 0.9 });
    await s.hold(1.2);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'multi', url);
}
