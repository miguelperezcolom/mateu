// D1 Netlify — the LOCAL scenes: the static starter (starters/static) bundled on Mateu 3.3.0 (real Maven output).
// The scenes with an `owner` field in script.json are not filmed here:
//   deploy, deploys — the owner's own screen recordings (their Netlify login), imported with
//                     scripts/import-clip.sh deploy/netlify <scene> <recording> [start]
//   site            — filmed here once the owner has deployed: SITE_URL=https://<site>.netlify.app
// See SHOTS.md for the shot list and what must stay off-screen.
import { VIEW, waitOn } from '../../../scripts/explorer.mjs';

export async function run(c) {
  c.term('bundle', 'mvn -B -ntp package -Dmateu.version=3.3.0 2>&1', {
    cwd: 'starters/static', show: 'mvn package', keep: /mateu-bundle|BUILD|Total time|ERROR/ });
  c.term('ls', 'ls -p target/mateu-bundle | grep -v "\\.gz$"', { cwd: 'starters/static', show: 'ls target/mateu-bundle' });

  const site = process.env.SITE_URL;
  if (!site) { console.log('site: SITE_URL not set — the deployed-site scene is filmed after the owner deploys'); return; }
  await c.shot('site', c.open(site, 'text=Browse products'), async (s, page) => {
    await s.cameraNow('full');
    await s.moveTo({ x: 900, y: 500 }, 0.01);
    await s.hold(0.8);
    await s.click(page.getByText('Products', { exact: true }).first(), { dur: 0.8 });
    await waitOn(s, async () => (await page.getByText('Espresso machine').count()) > 0, 'the products listing');
    await s.hold(0.8);
    // a deep link, loaded from scratch: the bundle's _redirects fallback answers it with index.html
    await page.goto(new URL('/products', site).href);
    await waitOn(s, async () => (await page.getByText('Espresso machine').count()) > 0, 'the deep-linked listing');
    await s.hold(1.0);
    await s.park(0.8);
  }, VIEW);
}
