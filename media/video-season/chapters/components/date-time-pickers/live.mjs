// C3 Date, time and date-time pickers — what is filmed: the Mateu Explorer (demo/demo-explorer on Mateu 3.1.2),
// entry Behaviour → Forms → Every basic field type. Values are picked and typed; no action button is pressed.
// Renderer-neutral where it can be: fields by accessible label, calendar days and times by role and name.
import { VIEW, waitOn, visible, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/field-types-basic';

export async function run(c) {
  const url = c.base + ROUTE;
  const field = (page, label) => page.getByLabel(label, { exact: true }).first();

  await c.shot('date', c.open(ROUTE, 'text=Every basic field type'), async (s, page) => {
    await scrollNow(page, field(page, 'Decimal'), 150);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(1, -0.5);
    await s.click(field(page, 'Date'), { dur: 0.9 });
    const day = page.getByRole('gridcell', { name: /^20 November 2026/ }).first();
    await waitOn(s, visible(day), 'the calendar');
    await s.settleFrames(20);   // the calendar scrolls to the selected month first: aim once it has settled
    await s.moveTo(page.getByText('2027', { exact: true }).filter({ visible: true }).first(), 1.0);
    await s.hold(0.6);
    await s.moveTo(page.getByRole('button', { name: 'Today' }).first(), 0.9);
    await s.untilCue(2, -0.2);
    await s.click(day, { dur: 0.9 });
    await waitOn(s, async () => (await field(page, 'Date').inputValue()) === '11/20/2026', 'the picked day (11/20/2026)');
    await s.camera(field(page, 'Date'), { dur: 0.8, pad: 170, zmax: 1.5 });
    await s.untilCue(3, -0.3);
    await s.click(field(page, 'Date'), { dur: 0.5 });
    await s.press('Escape');
    await s.press('ControlOrMeta+A');
    await s.type('12/24/2026');
    await s.press('Enter');
    await s.hold(1.0);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'date', url);

  await c.shot('time', c.open(ROUTE, 'text=Every basic field type'), async (s, page) => {
    await scrollNow(page, field(page, 'Decimal'), 150);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.hold(0.4);
    await s.click(field(page, 'Time'), { dur: 0.8 });
    const ten = page.getByRole('option', { name: '10:00' }).first();
    await waitOn(s, visible(ten), 'the list of times');
    await s.untilCue(1, -0.2);
    await s.click(ten, { dur: 0.9 });
    await s.hold(0.5);
    await s.camera(field(page, 'Time'), { dur: 0.8, pad: 170, zmax: 1.5 });
    await s.click(field(page, 'Time'), { dur: 0.4 });
    await s.press('Escape');
    await s.press('ControlOrMeta+A');
    await s.type('10:45');
    await s.press('Enter');
    await s.untilCue(2, -0.3);
    // the date-time field: its label and its two inputs (the date and the time)
    const lb = await page.getByText('Date time', { exact: true }).filter({ visible: true }).first().boundingBox();
    const dtBox = { x: lb.x, y: lb.y, width: 400, height: 80 };
    await s.camera(dtBox, { dur: 0.9, pad: 150, zmax: 1.5 });
    await s.moveTo({ x: lb.x + 110, y: lb.y + 50 }, 0.8);
    await s.hold(0.6);
    await s.moveTo({ x: lb.x + 300, y: lb.y + 50 }, 0.8);
    await s.hold(1.5);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'time', url);
}
