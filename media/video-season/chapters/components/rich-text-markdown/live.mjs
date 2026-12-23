// C8 Rich text, Markdown and HTML — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Behaviour →
// Forms → Rich text, Markdown & HTML. Save is not pressed; Preview is a client-side toggle.
import { VIEW, waitOn, scrollNow, scrollTo, setOrigin } from '../../../scripts/explorer.mjs';

const ROUTE = '/behaviour/forms/stereotype-rich-text';

export async function run(c) {
  await c.shot('live', c.open(ROUTE, 'text=Rich text, Markdown & HTML'), async (s, page) => {
    const editor = page.locator('mateu-rich-text-editor').first();
    const area = editor.locator('[contenteditable="true"]').first();
    const bold = page.getByRole('button', { name: 'Bold' }).first();
    const word = area.getByText('Rooms with a', { exact: false }).filter({ visible: true }).first();
    // each source editor has one toggle, which reads Preview, then Edit: take it inside its own editor
    const source = (i) => page.locator('mateu-markup-editor').nth(i);
    const toggle = (i) => source(i).getByRole('button').first();
    const previewing = async (i) => (await toggle(i).getAttribute('aria-pressed')) === 'true';
    await scrollNow(page, page.getByText('An article', { exact: true }), 110);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 430 }, 0.01);
    await s.untilCue(0, 0.3);
    await s.camera(editor, { dur: 1.0, pad: 80, zmax: 1.5 });
    await s.untilCue(1, -0.6);
    const wb = await word.boundingBox();
    await s.moveTo({ x: wb.x + 22, y: wb.y + wb.height / 2 }, 0.6);   // "Rooms"
    await s.dblclick(null);
    await s.click(bold, { dur: 0.7 });
    await waitOn(s, async () => (await area.innerHTML()).match(/<(strong|b)>Rooms<\/(strong|b)>/), 'Rooms in bold');
    await s.hold(0.6);
    await s.untilCue(2, -1.0);
    await s.camera('full', { dur: 0.6 });
    await scrollTo(s, page, page.getByText('Summary', { exact: true }).filter({ visible: true }).first(), { top: 160, dur: 0.8 });
    await s.click(toggle(0), { dur: 0.9 });
    await waitOn(s, () => previewing(0), 'the summary previewed');
    await s.untilCue(3, -0.4);
    await s.click(toggle(1), { dur: 0.8 });
    await waitOn(s, () => previewing(1), 'the footer previewed');
    await s.hold(1.0);
    await s.camera('full', { dur: 1.0 });
    await s.park(0.8);
  }, VIEW);
  await setOrigin(c, 'live', c.base + ROUTE);
}
