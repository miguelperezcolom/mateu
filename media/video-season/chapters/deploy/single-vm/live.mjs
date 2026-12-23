// D2 One VM, docker compose and Caddy — what is filmed: the files of deploy/single-vm run with Docker Desktop on
// the recording machine, APP_HOST=app.localhost, the app being the repository's Spring Boot starter
// (starters/spring-mvc) built on Mateu 3.3.0 with deploy/single-vm/Dockerfile and tagged mateu-starter:3.3.0.
// Before recording: `docker tag <that image> mateu-starter:3.3.0`; ports 80/443 free. The stack is brought down
// first, so `up` films a real start. Terminal output is the real output (paths relative to the repo).
// Caddy signs app.localhost with its own local CA, so the browser context accepts that certificate
// (ignoreHTTPSErrors) — said in the narration.
import { VIEW, waitOn } from '../../../scripts/explorer.mjs';
import { writeFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const DIR = 'deploy/single-vm';
const URL = 'https://app.localhost/';
const STATS = 'docker stats --no-stream --format "table {{.Name}}\\t{{.MemUsage}}\\t{{.CPUPerc}}" mateu-caddy-1 mateu-app-1';

export async function run(c) {
  const env = resolve(c.repo, DIR, '.env');
  writeFileSync(env, 'APP_HOST=app.localhost\nAPP_IMAGE=mateu-starter:3.3.0\nAPP_MEMORY=512m\n');
  try {
    c.term('down', 'docker compose down 2>&1', { cwd: DIR });
    // up returns at once; wait (off camera) until the app answers through Caddy, so the next commands show it running
    c.term('up', 'docker compose up -d 2>&1 | awk \'!seen[$0]++\' && for i in $(seq 1 60); do curl -sk -o /dev/null -w "%{http_code}" https://app.localhost/ | grep -q 200 && break; sleep 1; done',
      { cwd: DIR, show: 'docker compose up -d', keep: /(Created|Started)\s*$/ });
    const PS = 'docker compose ps --format "table {{.Service}}\\t{{.Status}}\\t{{.Ports}}"';
    c.term('ps', PS, { cwd: DIR });
    c.term('curl', "curl -skI https://app.localhost/ | grep -iE '^(HTTP|alt-svc|content-type|via)' | tr -d '\\r'",
      { cwd: DIR, show: "curl -skI https://app.localhost/ | grep -iE '^(HTTP|alt-svc|content-type|via)'" });

    await c.shot('live', c.open(URL, 'text=Browse products'), async (s, page) => {
      const tab = page.getByText('Products', { exact: true }).first();
      await s.cameraNow('full');
      await s.moveTo({ x: 900, y: 500 }, 0.01);
      await s.moveTo(tab, 1.0);
      await s.untilCue(1, -0.6);
      await s.click(tab, { dur: 0.6 });
      await waitOn(s, async () => (await page.getByText('Espresso machine').count()) > 0, 'the products listing');
      await s.hold(1.2);
      await s.park(0.8);
    }, { ...VIEW, context: { ignoreHTTPSErrors: true } });

    // a few more requests so the memory reading reflects a used app, then the real reading
    c.term('stats', 'for i in 1 2 3; do curl -sk -o /dev/null https://app.localhost/; done; ' + STATS,
      { cwd: DIR, show: STATS });
  } finally {
    rmSync(env, { force: true });
  }
}
