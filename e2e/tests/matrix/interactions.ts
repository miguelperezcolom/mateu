import type { Locator, Page } from '@playwright/test';
import type { Finding } from '../ux/checks';

/**
 * Interactions every gallery page gets, resolved only by ARIA role/state (so they run on every
 * renderer unchanged):
 * - every tab (≤ 8) can be selected: clicking it makes it `aria-selected`;
 * - every disclosure (`aria-expanded`, ≤ 6) toggles when clicked, or opens a dialog/menu/listbox;
 * - every enabled text box (≤ 6) takes typed text;
 * - after all that, the page still shows content and threw nothing.
 * Named tasks (validation, overlays…) live in tasks.ts.
 */
const visibleAll = async (loc: Locator, max: number) => {
  const out: Locator[] = [];
  const n = Math.min(await loc.count(), 40);
  for (let i = 0; i < n && out.length < max; i++) {
    const l = loc.nth(i);
    if (await l.isVisible().catch(() => false)) out.push(l);
  }
  return out;
};
const nameOf = async (l: Locator) => ((await l.getAttribute('aria-label').catch(() => null)) ?? (await l.innerText().catch(() => '')) ?? '')
  .trim().replace(/\s+/g, ' ').slice(0, 40);

export async function genericInteractions(page: Page): Promise<Finding[]> {
  const findings: Finding[] = [];

  for (const tab of await visibleAll(page.getByRole('tab'), 8)) {
    if ((await tab.getAttribute('aria-disabled')) === 'true') continue;
    const name = await nameOf(tab);
    await tab.click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(250);
    const selected = await tab.getAttribute('aria-selected').catch(() => null);
    if (selected !== 'true') findings.push({ check: 'interaction', rule: 'tab-not-selectable', sample: `tab "${name}" aria-selected=${selected}` });
  }

  for (const toggle of await visibleAll(page.locator('[aria-expanded]'), 6)) {
    if ((await toggle.getAttribute('aria-disabled')) === 'true' || (await toggle.isDisabled().catch(() => false))) continue;
    const name = await nameOf(toggle);
    const before = await toggle.getAttribute('aria-expanded');
    const overlaysBefore = await page.locator('[role=dialog], [role=menu], [role=listbox]').count();
    await toggle.click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(300);
    const after = await toggle.getAttribute('aria-expanded').catch(() => before);
    const overlaysAfter = await page.locator('[role=dialog], [role=menu], [role=listbox]').count();
    if (after === before && overlaysAfter === overlaysBefore) {
      findings.push({ check: 'interaction', rule: 'disclosure-dead', sample: `"${name}" stays aria-expanded=${before}` });
    }
    // put it back and close whatever opened
    if (after !== before) await toggle.click({ timeout: 3000 }).catch(() => {});
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(150);
  }

  for (const box of await visibleAll(page.getByRole('textbox'), 6)) {
    if (!(await box.isEditable().catch(() => false))) continue;
    const name = await nameOf(box);
    // an amount is a textbox for numbers (inputmode=decimal): it rightly takes no letters
    const text = (await box.getAttribute('inputmode').catch(() => null)) === 'decimal' ? '42' : 'Mateu 42';
    try {
      await box.click({ timeout: 3000 });
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type(text, { delay: 5 });
      const value = await box.evaluate((e) => (e as HTMLInputElement).value ?? e.textContent ?? '').catch(() => '');
      if (!String(value).includes(text)) findings.push({ check: 'interaction', rule: 'textbox-ignores-typing', sample: `"${name}" value=${JSON.stringify(String(value).slice(0, 30))}` });
    } catch (e) {
      findings.push({ check: 'interaction', rule: 'textbox-not-clickable', sample: `"${name}": ${String(e).split('\n')[0].slice(0, 80)}` });
    }
  }
  await page.keyboard.press('Escape').catch(() => {});
  return findings;
}
