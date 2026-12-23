// C52 Feature grid — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → FAQ, features, testimonials
// & cookies: the grid of its YAML panel, then the Java one, pressing Spa (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

// the page's cookie notice was closed before (its cookie is set): it would cover the corner of the picture
const OPTS = { ...VIEW, cookies: [{ name: 'explorer-cookie-demo', value: 'dismiss' }] };
const ROUTE = '/components/display/landing-blocks';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('grid', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('FeatureGrid', 'mateu-feature-grid')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('FeatureGrid', 'mateu-feature-grid')).nth(0), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('FeatureGrid', 'mateu-feature-grid')).nth(0).getByText('120 rooms', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('FeatureGrid', 'mateu-feature-grid')).nth(0).getByText('Two restaurants', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('FeatureGrid', 'mateu-feature-grid')).nth(0).getByText('Free parking', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.hold(1.8);
    await s.park(0.6);
  }, OPTS);
  await setOrigin(c, 'grid', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('FeatureGrid', 'mateu-feature-grid')).nth(1), 500);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 720 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('FeatureGrid', 'mateu-feature-grid')).nth(1).getByText('Spa', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, 0.6);
    await s.click(page.locator(mt('FeatureGrid', 'mateu-feature-grid')).nth(1).getByText('Spa', { exact: true }).filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/Spa: open 9:00/).filter({ visible: true }).first()), 'page.getByText(/Spa: open 9:00/).filter({ visible: true }).first()');
    await s.hold(3.0);
    await s.park(0.6);
  }, OPTS);
  await setOrigin(c, 'action', c.base + ROUTE);
}
