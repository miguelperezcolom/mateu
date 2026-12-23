// D1 Netlify — the LOCAL scenes: the static starter (starters/static) bundled on Mateu 3.3.0 (real Maven output).
// deploy  — the real netlify-cli (27.12.0, logged in on the recording machine) deploying the bundle to a throwaway
//           site, draft then --prod. NETLIFY_SITE_ID_FILE names a file holding that site's id (never committed).
//           Spinner frames are dropped; the URL and ✔ lines are kept. No account e-mail is printed.
// site    — the deployed site, filmed here: SITE_URL=https://<site>.netlify.app
// deploys — the owner's own screen recording of the Deploys page (their Netlify login), imported with
//           scripts/import-clip.sh deploy/netlify deploys <recording> [start]. See SHOTS.md.
import { VIEW, waitOn } from '../../../scripts/explorer.mjs';

export async function run(c) {
  c.term('bundle', 'mvn -B -ntp package -Dmateu.version=3.3.0 2>&1', {
    cwd: 'starters/static', show: 'mvn package', keep: /mateu-bundle|BUILD|Total time|ERROR/ });
  c.term('ls', 'ls -p target/mateu-bundle | grep -v "\\.gz$"', { cwd: 'starters/static', show: 'ls target/mateu-bundle' });

  const idFile = process.env.NETLIFY_SITE_ID_FILE;
  if (idFile) {
    const DEPLOY = 'NETLIFY_SITE_ID=$(cat ' + JSON.stringify(idFile) + ') npx -y netlify-cli@27.12.0 deploy --no-build --dir=target/mateu-bundle';
    const keep = /✔|Deploy path|URL:|Deploy complete/;
    c.term('deploy', DEPLOY + ' 2>&1', { cwd: 'starters/static', show: 'npx netlify-cli deploy --dir=target/mateu-bundle', keep });
    c.term('deployprod', DEPLOY + ' --prod 2>&1', { cwd: 'starters/static', show: 'npx netlify-cli deploy --dir=target/mateu-bundle --prod', keep });
  } else console.log('deploy: NETLIFY_SITE_ID_FILE not set — the deploy terminal is not run');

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
