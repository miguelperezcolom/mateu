// C109 Partial — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Composition & plumbing → Partial & ComponentRef: the same opening hours, twice, in its
// YAML panel, then in the Java one.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/composition/partial';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('twice', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByText('Opening hours', { exact: true }).nth(0), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.getByText('Opening hours', { exact: true }).nth(0), page.getByText('Closed on Mondays, 1 January and 25 December', { exact: true }).nth(1)], { dur: 1.0, pad: 90, zmax: 1.7 });
    await s.moveTo(page.getByText('Opening hours', { exact: true }).nth(0), 0.9);
    await s.hold(0.6);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.getByText('Opening hours', { exact: true }).nth(1), 1.0);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'twice', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.getByText('Opening hours', { exact: true }).nth(2), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.getByText('Opening hours', { exact: true }).nth(2), page.getByText('Members enter free, any day', { exact: true }).last()], { dur: 1.0, pad: 100, zmax: 1.7 });
    await s.moveTo(page.getByText('Opening hours', { exact: true }).nth(2), 0.9);
    await s.hold(2.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
