// C71 Ledger — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Status, KPIs & cards → Status lists,
// ledger & process monitor: the bill of its YAML panel, then the one built in Java.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/status-and-kpis/status-lists';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('bill', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Ledger', 'mateu-ledger')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Ledger', 'mateu-ledger')).nth(0), { dur: 1.0, pad: 60, zmax: 1.35 });
    await s.moveTo(page.locator(mt('Ledger', 'mateu-ledger')).nth(0).getByText('Room 102 — 3 nights', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.2);
    await s.moveTo(page.locator(mt('Ledger', 'mateu-ledger')).nth(0).getByText('Included', { exact: true }).filter({ visible: true }).first(), 1.0);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('Ledger', 'mateu-ledger')).nth(0).getByText('250.00').filter({ visible: true }).first(), 0.8);
    await s.untilCue(2, -0.4);
    await s.moveTo(page.locator(mt('Ledger', 'mateu-ledger')).nth(0).getByText('920.50').filter({ visible: true }).first(), 0.8);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'bill', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Ledger', 'mateu-ledger')).nth(1), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Ledger', 'mateu-ledger')).nth(1), { dur: 1.0, pad: 80, zmax: 1.55 });
    await s.moveTo(page.locator(mt('Ledger', 'mateu-ledger')).nth(1).getByText('Breakfast', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('Ledger', 'mateu-ledger')).nth(1).getByText('890.00').filter({ visible: true }).first(), 1.0);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
