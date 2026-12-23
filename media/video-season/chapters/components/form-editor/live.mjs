// C107 Form editor — what is filmed: the Mateu Explorer (demo/demo-explorer), entry Components → Interactive widgets → FormEditor & Workflow: the form of its YAML panel, looking at
// a field, then adding one. The edits stay in the browser.
import { VIEW, scrollNow, setOrigin, mt } from '../../../scripts/explorer.mjs';

const ROUTE = '/components/interactive-widgets/form-editor';
const t = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

export async function run(c) {
  await c.shot('fields', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('FormEditor', 'mateu-form-editor')).nth(0), 260);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 700 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.camera(page.locator(mt('FormEditor', 'mateu-form-editor')).nth(0), { dur: 1.0, pad: 40, zmax: 1.35 });
    await s.moveTo(page.locator(mt('FormEditor', 'mateu-form-editor')).nth(0).getByText('Borrowing museum').filter({ visible: true }).first(), 0.9);
    await s.hold(0.3);
    await s.untilCue(1, -0.3);
    await s.click(page.locator(mt('FormEditor', 'mateu-form-editor')).nth(0).getByText('Insured value').filter({ visible: true }).first());
    await s.hold(2.2);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'fields', c.base + ROUTE);

  await c.shot('add', c.open(ROUTE, 'text=In YAML'), async (s, page) => {
    await scrollNow(page, page.locator(mt('FormEditor', 'mateu-form-editor')).nth(0), 200);
    await s.cameraNow('full');
    await s.moveTo({ x: 1450, y: 760 }, 0.01);
    await s.untilCue(0, 0.4);
    await s.click(page.locator(mt('FormEditor', 'mateu-form-editor')).nth(0).getByText('Add Field').filter({ visible: true }).first());
    await s.hold(0.6);
    // the new field's properties: a panel inside the editor (Vaadin) or a dialog over the page (the React kits)
    const props = (await page.getByRole('dialog').count()) ? page.getByRole('dialog').first() : page.locator(mt('FormEditor', 'mateu-form-editor')).nth(0);
    await s.click(props.getByText(/^\s*Field properties\s*$/i).filter({ visible: true }).first(), { dur: 0.6 });
    await s.click(props.getByRole('textbox').nth(1), { dur: 0.5 });   // ID, then Label
    await s.press('ControlOrMeta+a');
    await s.type('Contact');
    await s.hold(2.0);
    await s.park(0.6);
  }, VIEW);
  await setOrigin(c, 'add', c.base + ROUTE);
}
