// D4 Native image — what is filmed: the repository's Spring Boot starter (starters/spring-mvc) on Mateu 3.3.0, as
// mateu-starter:3.3.0 (deploy/single-vm/Dockerfile, JVM) and mateu-starter:3.3.0-native (Dockerfile.native,
// GraalVM 25), started in Docker Desktop with one CPU each. The start-up lines are Spring Boot's own; the memory
// is docker stats after the same requests to each (shell, home, products, five times). Terminal output is real.
import { VIEW, waitOn } from '../../../scripts/explorer.mjs';

const RUN = (name, mem, port, img) => `docker run -d --name ${name} --memory ${mem} --cpus 1 -p ${port}:8080 ${img}`;
const WAIT = (name) => `until docker logs ${name} 2>&1 | grep -q "Started Application"; do sleep 0.1; done`;
const LOAD = (port) => `for r in 1 2 3 4 5; do curl -s -o /dev/null http://localhost:${port}/; for route in "" /home /products; do curl -s -o /dev/null -X POST -H 'Content-Type: application/json' http://localhost:${port}/mateu/v3/sync/_no_route -d "{\\"serverSideType\\":\\"com.example.app.Shell\\",\\"route\\":\\"$route\\",\\"consumedRoute\\":\\"\\",\\"actionId\\":\\"\\",\\"componentState\\":{}}"; done; done`;

export async function run(c) {
  c.term('clean', 'docker rm -f jvm native 2>&1');
  c.term('runjvm', `${RUN('jvm', '512m', 18091, 'mateu-starter:3.3.0')} && ${WAIT('jvm')}`, { show: RUN('jvm', '512m', 18091, 'mateu-starter:3.3.0') });
  c.term('logjvm', 'docker logs jvm | grep -o "Started.*"');
  c.term('runnative', `${RUN('native', '128m', 18092, 'mateu-starter:3.3.0-native')} && ${WAIT('native')}`, { show: RUN('native', '128m', 18092, 'mateu-starter:3.3.0-native') });
  c.term('lognative', 'docker logs native | grep -o "Started.*"');

  await c.shot('live', c.open('http://localhost:18092/', 'text=Browse products'), async (s, page) => {
    const tab = page.getByText('Products', { exact: true }).first();
    await s.cameraNow('full');
    await s.moveTo({ x: 900, y: 500 }, 0.01);
    await s.hold(0.6);
    await s.click(tab, { dur: 0.8 });
    await waitOn(s, async () => (await page.getByText('Espresso machine').count()) > 0, 'the products listing');
    await s.hold(1.0);
    await s.park(0.8);
  }, VIEW);

  c.term('stats', `${LOAD(18091)}; ${LOAD(18092)}; sleep 3; docker stats --no-stream jvm native`, { show: 'docker stats --no-stream jvm native' });
  c.term('cleanup', 'docker rm -f jvm native 2>&1');
}
