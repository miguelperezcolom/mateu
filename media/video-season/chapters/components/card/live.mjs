// C42 Card — what is filmed: the Mateu Explorer (demo/demo-explorer on Mateu 3.1.2), entry Components → Display
// → Card, Details, Tooltip & Popover. Only the cards are framed; the footer buttons are NOT pressed (one
// navigates, one runs an action; filmed on 3.1.2, before the busy button of 3.2.0). Renderer-neutral: by visible text.
import { VIEW, scrollNow, scrollTo, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/card';

export async function run(c) {
  const url = c.base + ROUTE;
  const txt = (page, t) => page.getByText(t, { exact: true }).filter({ visible: true }).first();

  await c.shot('yaml', c.open(ROUTE, 'text=Card, Details, Tooltip & Popover'), async (s, page) => {
    await scrollNow(page, txt(page, 'In YAML'), 120);
    await s.cameraNow('full');
    await s.moveTo({ x: 1100, y: 600 }, 0.01);
    await s.untilCue(1, -0.4);
    const deluxe = [page.getByRole('img', { name: 'Sea view' }).first(), txt(page, 'See availability')];
    await s.camera(deluxe, { dur: 1.0, pad: 50, zmax: 1.6 });
    await s.moveTo(page.getByRole('img', { name: 'Sea view' }).first(), 0.8);
    await s.hold(0.4);
    await s.moveTo(txt(page, '€ 380'), 0.7);
    await s.hold(0.4);
    await s.moveTo(txt(page, 'See availability'), 0.8);
    await s.untilCue(2, -0.3);
    await s.camera([txt(page, 'Marta Ruiz'), txt(page, 'On shift until 16:00 · floors 1 to 3.')], { dur: 0.9, pad: 120, zmax: 1.6 });
    await s.moveTo(txt(page, 'Housekeeping supervisor'), 0.8);
    await s.untilCue(3, -0.5);
    await scrollTo(s, page, txt(page, 'A horizontal card'), { top: 380, dur: 0.9 });
    await s.camera([page.getByRole('img', { name: 'Guest portrait' }).first(), txt(page, 'Media on the left, the rest beside it.')], { dur: 0.9, pad: 90, zmax: 1.6 });
    await s.moveTo(page.getByRole('img', { name: 'Guest portrait' }).first(), 0.8);
    await s.hold(1.2);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'yaml', url);

  await c.shot('java', c.open(ROUTE, 'text=Card, Details, Tooltip & Popover'), async (s, page) => {
    await scrollNow(page, txt(page, 'In Java, with a button that runs'), 200);
    await s.cameraNow([txt(page, 'Junior suite'), txt(page, 'Hold for 24 h')], { pad: 110, zmax: 1.6 });
    await s.moveTo({ x: 900, y: 520 }, 0.01);
    await s.hold(0.4);
    await s.moveTo(txt(page, 'Junior suite'), 0.9);
    await s.hold(0.5);
    await s.moveTo(txt(page, 'Hold for 24 h'), 0.9);
    await s.hold(0.8);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'java', url);
}
