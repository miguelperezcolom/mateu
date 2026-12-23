// C28 TabLayout — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout → Tabs, accordions & carousel,
// its YAML panel.
import { VIEW, scrollNow, setOrigin, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/tabs-and-accordions';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('tabs', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'In YAML'), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    const tab = (name) => page.getByRole('tab', { name }).first();
    await s.untilCue(0, 0.4);
    await s.moveTo(tab('Amenities'), 0.9);
    await s.untilCue(1, -0.3);
    await s.click(tab('Overview'));
    await waitOn(s, visible(page.getByText(/^Deluxe sea view, 32 m²/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(0.4);
    await s.moveTo(page.getByText(/^Deluxe sea view, 32 m²/).filter({ visible: true }).first(), 0.7);
    await s.untilCue(2, 0.7);
    await s.press('Alt+2');
    await t(page, 'Nespresso machine').waitFor({ timeout: 5000 });
    await s.hold(2.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'tabs', c.base + ROUTE);
}
