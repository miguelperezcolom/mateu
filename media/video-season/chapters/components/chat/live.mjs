// C106 Chat — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Interactive widgets → Chat, MessageList & MessageInput: asking the small agent of its
// YAML panel (it knows three paintings, there is no model behind it), then signing the visitor book of the Java one.
import { VIEW, scrollNow, setOrigin, mt, waitOn, visible } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/interactive-widgets/chat';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('ask', c.open(ROUTE, 'mateu-chat'), async (s, page) => {
    await scrollNow(page, page.locator(mt('Chat', 'mateu-chat')).nth(0), 280);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('Chat', 'mateu-chat')).nth(0), { dur: 1.0, pad: 40, zmax: 1.35 });
    await s.click(page.locator(mt('Chat', 'mateu-chat')).first().getByRole('textbox').first());
    await s.type('Tell me about the starry night');
    await s.untilCue(1, -0.5);
    await s.click(page.locator(mt('Chat', 'mateu-chat')).getByText('Send', { exact: true }));
    await waitOn(s, visible(page.locator(mt('Chat', 'mateu-chat')).getByText(/Saint-Rémy/).filter({ visible: true }).first()), 'ocator(mt(Chat, mateu-chat)).getByText(/Saint-Rémy/).filter({ visible: true }).first()');
    await s.hold(2.6);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'ask', c.base + ROUTE);

  await c.shot('book', c.open(ROUTE, 'mateu-chat'), async (s, page) => {
    await scrollNow(page, page.getByText('Please open the café earlier on Sundays!', { exact: true }), 480);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.locator(mt('Chat', 'mateu-chat')).getByRole('textbox').first());
    await s.type('We loved it. Thank you!');
    await s.untilCue(1, -0.4);
    await s.press('Enter');
    await waitOn(s, visible(page.getByText('We loved it. Thank you!', { exact: true }).last()), 'e.getByText(We loved it. Thank you!, { exact: true }).last()');
    await s.hold(2.4);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'book', c.base + ROUTE);
}
