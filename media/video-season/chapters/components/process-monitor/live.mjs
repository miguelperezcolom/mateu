// C72 Process monitor — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → Status lists,
// ledger & process monitor: the three processes of its YAML panel, then the Java one, pressing Retry (it only returns a message).
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/status-lists';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('rows', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ProcessMonitor', 'mateu-process-monitor')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('ProcessMonitor', 'mateu-process-monitor')).nth(0), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('ProcessMonitor', 'mateu-process-monitor')).nth(0).getByText('Channel manager sync', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.2);
    await s.moveTo(page.locator(mt('ProcessMonitor', 'mateu-process-monitor')).nth(0).getByText(/^\s*1204\b/).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('ProcessMonitor', 'mateu-process-monitor')).nth(0).getByText('Invoice export', { exact: true }).filter({ visible: true }).first(), 1.0);
    await s.hold(0.2);
    await s.moveTo(page.locator(mt('ProcessMonitor', 'mateu-process-monitor')).nth(0).getByText('4 errors').filter({ visible: true }).first(), 0.9);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'rows', c.base + ROUTE);

  await c.shot('action', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('ProcessMonitor', 'mateu-process-monitor')).nth(1), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1300, y: 720 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.moveTo(page.locator(mt('ProcessMonitor', 'mateu-process-monitor')).nth(1).getByText('Invoice export', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.untilCue(1, 0.2);
    await s.click(page.locator(mt('ProcessMonitor', 'mateu-process-monitor')).nth(1).getByText('Retry').filter({ visible: true }).first());
    await waitOn(s, visible(page.getByText(/Invoice export re-queued/).filter({ visible: true })), 'the message');   // filmed: the page clock runs only per frame
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'action', c.base + ROUTE);
}
