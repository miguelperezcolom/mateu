// C53 Testimonials — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → FAQ, features, testimonials
// & cookies: the quotes of its YAML panel, then the one built in Java.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

// the page's cookie notice was closed before (its cookie is set): it would cover the corner of the picture
const OPTS = { ...VIEW, cookies: [{ name: 'explorer-cookie-demo', value: 'dismiss' }] };
const ROUTE = '/components/display/landing-blocks';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('quotes', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Testimonials', 'mateu-testimonials')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Testimonials', 'mateu-testimonials')).nth(0), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('Testimonials', 'mateu-testimonials')).nth(0).getByText('Elena Marín', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.4);
    await s.moveTo(page.locator(mt('Testimonials', 'mateu-testimonials')).nth(0).getByText('Stayed in October 2026', { exact: true }).filter({ visible: true }).first(), 0.6);
    await s.untilCue(1, -0.4);
    await s.moveTo({ x: 860, y: 362 }, 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, OPTS);
  await setOrigin(c, 'quotes', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Testimonials', 'mateu-testimonials')).nth(1), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Testimonials', 'mateu-testimonials')).nth(1), { dur: 1.0, pad: 110, zmax: 1.5 });
    await s.moveTo(page.locator(mt('Testimonials', 'mateu-testimonials')).nth(1).getByText('Ana Soler', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(2.0);
    await s.park(0.6);
  }, OPTS);
  await setOrigin(c, 'java', c.base + ROUTE);
}
