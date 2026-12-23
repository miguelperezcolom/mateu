// C51 FAQ — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → FAQ, features, testimonials
// & cookies: the questions of its YAML panel, then the one built in Java.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

// the page's cookie notice was closed before (its cookie is set): it would cover the corner of the picture
const OPTS = { ...VIEW, cookies: [{ name: 'explorer-cookie-demo', value: 'dismiss' }] };
const ROUTE = '/components/display/landing-blocks';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('fold', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Faq', 'mateu-faq')).nth(0), 300);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Faq', 'mateu-faq')).nth(0), { dur: 1.0, pad: 70, zmax: 1.35 });
    await s.moveTo(page.locator(mt('Faq', 'mateu-faq')).nth(0).getByText('What time is check-in?', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, 0.2);
    await s.click(page.locator(mt('Faq', 'mateu-faq')).nth(0).getByText('Do you accept pets?', { exact: true }).filter({ visible: true }).first());
    await s.hold(1.0);
    await s.untilCue(2, -0.3);
    await s.click(page.locator(mt('Faq', 'mateu-faq')).nth(0).getByText('Is there an airport shuttle?', { exact: true }).filter({ visible: true }).first());
    await s.hold(1.8);
    await s.park(0.6);
  }, OPTS);
  await setOrigin(c, 'fold', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Faq', 'mateu-faq')).nth(1), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Faq', 'mateu-faq')).nth(1), { dur: 1.0, pad: 110, zmax: 1.5 });
    await s.moveTo(page.locator(mt('Faq', 'mateu-faq')).nth(1).getByText('Can I check in early?', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, 0.6);
    await s.click(page.locator(mt('Faq', 'mateu-faq')).nth(1).getByText('Can I check in early?', { exact: true }).filter({ visible: true }).first());
    await s.hold(2.0);
    await s.park(0.6);
  }, OPTS);
  await setOrigin(c, 'java', c.base + ROUTE);
}
