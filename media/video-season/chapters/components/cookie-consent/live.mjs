// C54 Cookie consent — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → FAQ, features,
// testimonials & cookies: its notice on a first visit, pressing Got it, and the same page on the next visit (its cookie set).
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

// the next visit: the cookie that Got it writes is already there
const OPTS = { ...VIEW, cookies: [{ name: 'explorer-cookie-demo', value: 'dismiss' }] };
const ROUTE = '/components/display/landing-blocks';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// the floating notice as each renderer draws it (the web renderer's library, the React kits, the rest by type)
const NOTICE = '.cc-window, .mateu-cookie-consent, [data-mateu-type="CookieConsent"]';
// off camera: the scene starts with the notice on screen, its fade-in over (the recorder also waits for animations)
const notice = (page) => page.locator(NOTICE).filter({ visible: true }).first();
const noticeShown = (page) => notice(page).waitFor({ state: 'visible', timeout: 20000 });

export async function run(c) {
  await c.shot('notice', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await noticeShown(page);
    await scrollNow(page, page.locator(mt('FeatureGrid', 'mateu-feature-grid')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(notice(page), { dur: 1.0, pad: 120, zmax: 1.9 });
    await s.moveTo(t(page, 'Cookie policy'), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.getByText('Got it', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.hold(1.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'notice', c.base + ROUTE);

  await c.shot('press', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await noticeShown(page);
    await scrollNow(page, page.locator(mt('FeatureGrid', 'mateu-feature-grid')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 420 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.getByText('Got it', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(0, 1.6);
    await s.click(page.getByText('Got it', { exact: true }).filter({ visible: true }).first());
    // off camera, as before: until no notice is shown any more (up to 5 s)
    for (let i = 0; i < 50 && (await page.locator(NOTICE).filter({ visible: true }).count()); i++) await page.waitForTimeout(100);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'press', c.base + ROUTE);

  await c.shot('later', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('FeatureGrid', 'mateu-feature-grid')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(t(page, 'Two restaurants'), 0.9);
    await s.hold(2.0);
    await s.park(0.6);
  }, OPTS);
  await setOrigin(c, 'later', c.base + ROUTE);
}
