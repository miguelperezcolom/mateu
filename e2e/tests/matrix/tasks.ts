import { expect, type Page } from '@playwright/test';
import type { Finding } from '../ux/checks';

/**
 * Named interaction tasks a gallery page asks for with `# matrix-task: <id>`. Each is written in
 * the user's vocabulary — roles, accessible names, visible text — so it runs on every renderer.
 * A task returns findings (check `task`) instead of throwing, so one broken step does not hide the
 * others; an exception is reported as `<id>-failed` by the spec.
 */
export type Task = (page: Page, trigger: string | null) => Promise<Finding[]>;

/** The control a task acts on: the named one (button, then label, then text), or the first matching `fallback`. */
const control = (page: Page, trigger: string | null, fallback: RegExp) => trigger
  ? page.getByRole('button', { name: trigger }).or(page.getByLabel(trigger, { exact: true })).or(page.getByText(trigger, { exact: true })).first()
  : page.getByRole('button', { name: fallback }).first();

const found = (rule: string, sample: string): Finding => ({ check: 'task', rule, sample });

/** The deep active element's accessible description and whether it is invalid. */
const activeState = (page: Page) => page.evaluate(() => {
  let a: Element | null = document.activeElement;
  while (a && (a as HTMLElement).shadowRoot?.activeElement) a = (a as HTMLElement).shadowRoot!.activeElement;
  if (!a) return null;
  const invalid = a.getAttribute('aria-invalid') === 'true' || (a.closest('[invalid]') !== null)
    || ((a.getRootNode() as ShadowRoot).host?.hasAttribute?.('invalid') ?? false);
  const ids = (a.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
  const root = a.getRootNode() as Document | ShadowRoot;
  const described = ids.map((id) => (root.getElementById?.(id) ?? document.getElementById(id))?.textContent?.trim() ?? '').join(' ');
  return { tag: a.tagName.toLowerCase(), invalid, described };
});

/** Whether an overlay is showing: a dialog, tooltip, menu or listbox, an open popover, a design system's opened overlay. */
const overlayOpen = (page: Page) => page.evaluate(() => {
  const shown = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const is = (e: Element) => {
    const role = e.getAttribute('role');
    if (role && ['dialog', 'alertdialog', 'tooltip', 'menu', 'listbox'].includes(role)) return true;
    try { if (e.matches(':popover-open')) return true; } catch { /* old engines */ }
    return /-(overlay|popover|tooltip)$/.test(e.tagName.toLowerCase()) && e.hasAttribute('opened');
  };
  const visit = (root: Document | ShadowRoot): boolean => {
    for (const e of Array.from(root.querySelectorAll('*'))) {
      if (is(e) && shown(e)) return true;
      if (e.shadowRoot && visit(e.shadowRoot)) return true;
    }
    return false;
  };
  return visit(document);
});

export const TASKS: Record<string, Task> = {
  /**
   * A required field left empty refuses the action: an error message appears near the field, it is
   * announced (aria-invalid + aria-describedby, or a live region / alert), and focus moves to the
   * first invalid field (or stays where the user can see the message).
   */
  validation: async (page, trigger) => {
    const out: Finding[] = [];
    const button = control(page, trigger, /validate|save|submit|send/i);
    await button.click({ timeout: 5000 });
    await page.waitForTimeout(800);
    const invalid = page.locator('[aria-invalid=true], [invalid]:not([invalid=false])');
    if ((await invalid.count()) === 0) out.push(found('validation-no-invalid-field', 'no field is marked aria-invalid after a refused action'));
    const message = page.getByText(/required|must|cannot be empty|obligatorio|please/i).first();
    if (!(await message.isVisible().catch(() => false))) out.push(found('validation-no-message', 'no visible error message'));
    const state = await activeState(page);
    if (!state || !state.invalid) out.push(found('validation-focus-not-on-error', `focus on ${state?.tag ?? 'nothing'} after the refusal`));
    else if (!state.described) out.push(found('validation-error-not-described', `${state.tag} is invalid but has no aria-describedby text`));
    return out;
  },

  /** A control on the page opens an overlay (dialog, popover, tooltip, menu); Esc closes it and focus returns. */
  'open-overlay': async (page, name) => {
    const out: Finding[] = [];
    const trigger = control(page, name, /open|show|more|menu|info|help|delete/i);
    // a modal opened on load is closed first, so the trigger can be reached
    if (await overlayOpen(page)) { await page.keyboard.press('Escape'); await page.waitForTimeout(400); }
    // a tooltip opens on hover/focus, everything else on a click
    await trigger.hover({ timeout: 5000 });
    await page.waitForTimeout(900);
    // opened by the pointer alone (a tooltip): the focus never was on the trigger, nothing to return
    const byHover = await overlayOpen(page);
    if (!byHover) {
      await trigger.click({ timeout: 5000 });
      await page.waitForTimeout(700);
    }
    if (!(await overlayOpen(page))) { out.push(found('overlay-did-not-open', `nothing opened from ${name ?? 'the first trigger'}`)); return out; }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    if (await overlayOpen(page)) out.push(found('overlay-esc-does-not-close', 'Esc leaves it open'));
    const back = await page.evaluate(() => {
      let a: Element | null = document.activeElement;
      while (a && (a as HTMLElement).shadowRoot?.activeElement) a = (a as HTMLElement).shadowRoot!.activeElement;
      return a ? a.tagName.toLowerCase() : 'body';
    });
    if (back === 'body' && !byHover) out.push(found('overlay-focus-not-returned', 'focus went to the body after closing'));
    return out;
  },
};

export { expect };
