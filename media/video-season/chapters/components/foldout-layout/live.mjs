// C30 FoldoutLayout — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Layout → Foldout layout,
// its YAML panel.
import { VIEW, scrollNow, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/layout/foldout-layout';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('fold', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, t(page, 'In YAML'), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    const strip = page.getByRole('button').filter({ hasText: 'History' }).first();
    await s.untilCue(0, 0.4);
    await s.moveTo(t(page, 'Lucía Fernández'), 0.9);
    await s.hold(0.7);
    await s.moveTo(t(page, 'Balance'), 0.9);
    await s.untilCue(1, -0.5);
    await s.click(strip);
    await t(page, 'Deposit paid').waitFor({ timeout: 5000 });
    await s.untilCue(2, -0.3);
    await s.click(page.getByRole('button', { name: 'Fold', exact: true }).first());
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'fold', c.base + ROUTE);
}
