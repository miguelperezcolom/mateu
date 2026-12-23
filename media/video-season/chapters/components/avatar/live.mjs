// C37 Avatar — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Images, icons,
// avatars & badges, its YAML panel. Nothing is pressed.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/media-and-badges';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('row', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Avatar', 'vaadin-avatar')).nth(0), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('Avatar', 'vaadin-avatar')).nth(0), page.locator(mt('Avatar', 'vaadin-avatar')).nth(2)], { dur: 1.0, pad: 140, zmax: 2.4 });
    await s.moveTo(page.locator(mt('Avatar', 'vaadin-avatar')).nth(0), 0.9);
    await s.untilCue(1, -0.4);
    await s.moveTo(page.locator(mt('Avatar', 'vaadin-avatar')).nth(1), 0.7);
    await s.untilCue(2, -0.4);
    await s.moveTo(page.locator(mt('Avatar', 'vaadin-avatar')).nth(2), 0.7);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'row', c.base + ROUTE);

  await c.shot('group', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Avatar', 'vaadin-avatar')).nth(0), 420);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera([page.locator(mt('Avatar', 'vaadin-avatar')).nth(0), page.locator(mt('Avatar', 'vaadin-avatar')).nth(2)], { dur: 1.0, pad: 140, zmax: 2.4 });
    const g = await page.locator(mt('AvatarGroup', 'vaadin-avatar-group')).first().boundingBox();
    await s.moveTo({ x: g.x + 20, y: g.y + 18 }, 0.9);
    await s.untilCue(1, -0.2);
    await s.moveTo({ x: g.x + 76, y: g.y + 18 }, 0.9);
    await s.hold(2.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'group', c.base + ROUTE);
}
