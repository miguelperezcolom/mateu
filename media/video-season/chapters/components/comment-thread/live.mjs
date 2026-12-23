// C56 Comment thread — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Display → Timeline, comments & files:
// the conversation of its YAML panel, then the one built in Java.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/display/activity';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
// a text block is as wide as its panel: the box of its first `width` px, from `a` to the bottom of `b`
const near = async (a, b, width) => { const p = await a.boundingBox(), q = await b.boundingBox(); return { x: p.x, y: p.y, width, height: q.y + q.height - p.y }; };

export async function run(c) {
  await c.shot('thread', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('CommentThread', 'mateu-comment-thread')).nth(0), 330);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator(mt('CommentThread', 'mateu-comment-thread')).nth(0), page.locator(mt('CommentThread', 'mateu-comment-thread')).nth(0), 640), { dur: 1.0, pad: 70, zmax: 1.6 });
    await s.moveTo(page.locator(mt('CommentThread', 'mateu-comment-thread')).nth(0).getByText('The guest asked for a quiet room, away from the lift.', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('CommentThread', 'mateu-comment-thread')).nth(0).getByText('Moved to 214, end of the corridor.', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.untilCue(1, -0.4);
    await s.moveTo({ x: 233, y: 344 }, 0.9);
    await s.untilCue(2, -0.4);
    await s.moveTo(page.locator(mt('CommentThread', 'mateu-comment-thread')).nth(0).getByText('Nerea Gil', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(1.8);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'thread', c.base + ROUTE);

  await c.shot('java', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('CommentThread', 'mateu-comment-thread')).nth(1), 380);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(await near(page.locator(mt('CommentThread', 'mateu-comment-thread')).nth(1), page.locator(mt('CommentThread', 'mateu-comment-thread')).nth(1), 560), { dur: 1.0, pad: 90, zmax: 1.6 });
    await s.moveTo(page.locator(mt('CommentThread', 'mateu-comment-thread')).nth(1).getByText('Quiet room, please.', { exact: true }).filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.moveTo(page.locator(mt('CommentThread', 'mateu-comment-thread')).nth(1).getByText('Moved to 214.', { exact: true }).filter({ visible: true }).first(), 0.8);
    await s.hold(1.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'java', c.base + ROUTE);
}
