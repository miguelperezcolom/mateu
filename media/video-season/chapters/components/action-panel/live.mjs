// C89 Action panel — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Actions & navigation → ActionPanel: its Java panel,
// opening the layer, hiding what is empty, then pressing an action (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/actions-and-navigation/action-panel';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

// the panel's entries are buttons; the panel itself may open outside the component's own element (a popover)
const entry = (page, name) => page.getByRole('button', { name: new RegExp(`^\\s*${name}`) }).first();

export async function run(c) {
  await c.shot('press', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ActionPanel', 'mateu-action-panel')).nth(0), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.locator(mt('ActionPanel', 'mateu-action-panel')).nth(0).getByText('I want to…').filter({ visible: true }).first());
    await s.hold(0.5);
    await s.moveTo(entry(page, 'Review open requests'), 0.9);
    await s.untilCue(1, -0.3);
    await s.moveTo(entry(page, 'Extend a loan'), 0.6);
    await s.untilCue(2, -0.3);
    await s.click(page.getByLabel('Hide unpopulated').first());
    await s.hold(2.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'press', c.base + ROUTE);

  await c.shot('run', c.open(ROUTE, 'text=In Java'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ActionPanel', 'mateu-action-panel')).nth(0), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.locator(mt('ActionPanel', 'mateu-action-panel')).nth(0).getByText('I want to…').filter({ visible: true }).first());
    await s.hold(0.4);
    await s.untilCue(1, -0.4);
    await s.click(entry(page, 'Review open requests'));
    await waitOn(s, visible(page.getByText(/Loans filtered by open/).filter({ visible: true }).first()), 'page.getByText(/Loans filtered by open/).filter({ visible: true }).first()');
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'run', c.base + ROUTE);
}
