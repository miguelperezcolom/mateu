import type { Page } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

/**
 * Layer A checks of the cross-renderer UX suite. Each returns FINDINGS: `{ check, rule, sample }`.
 * A finding's identity (for the ratchet) is check + rule; `sample` is for the human reading it.
 */
export interface Finding { check: string; rule: string; sample: string }

/** Texts the framework shows when a screen did not render. */
const FAILURE_TEXTS = ['Not found.', 'Unsupported component', 'is not supported by', 'Something went wrong', 'Page not found'];

/** Everything measured inside the page in one pass (walks open shadow roots). */
export async function domFindings(page: Page, phone: boolean): Promise<Finding[]> {
  return page.evaluate(({ phone, FAILURE_TEXTS }) => {
    const out: { check: string; rule: string; sample: string }[] = [];
    const vw = document.documentElement.clientWidth;
    const all: Element[] = [];
    const texts: string[] = [];
    const walk = (root: Document | ShadowRoot) => {
      for (const el of Array.from(root.querySelectorAll('*'))) {
        all.push(el);
        if ((el as HTMLElement).shadowRoot) walk((el as HTMLElement).shadowRoot!);
      }
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n: Node | null;
      while ((n = tw.nextNode())) {
        const p = (n as Text).parentElement;
        if (p && /^(STYLE|SCRIPT|TEMPLATE)$/.test(p.tagName)) continue;
        if (n.nodeValue && n.nodeValue.trim()) texts.push(n.nodeValue);
      }
    };
    walk(document);
    const describe = (el: Element) => {
      const label = (el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      const type = el.getAttribute('type') ? `[${el.getAttribute('type')}]` : '';
      const role = el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : '';
      return `${el.tagName.toLowerCase()}${type}${role}${label ? ` "${label}"` : ''}`;
    };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
    };

    // 1. renders
    const joined = texts.join(' ');
    for (const f of FAILURE_TEXTS) if (joined.includes(f)) out.push({ check: 'renders', rule: 'failure-text', sample: f });
    if (all.some((e) => e.tagName === 'MATEU-UNSUPPORTED')) out.push({ check: 'renders', rule: 'unsupported-placeholder', sample: 'mateu-unsupported' });
    if (joined.trim().length < 5) out.push({ check: 'renders', rule: 'blank', sample: 'no text on screen' });

    // 3. sideways overflow (document level: the user can scroll sideways)
    if (document.documentElement.scrollWidth > vw + 1) {
      const widest = all
        .filter((e) => visible(e) && getComputedStyle(e).position !== 'fixed')
        .map((e) => ({ e, right: e.getBoundingClientRect().right }))
        .filter((x) => x.right > vw + 1)
        .sort((a, b) => b.right - a.right)[0];
      out.push({ check: 'overflow', rule: 'page-scrolls-sideways', sample: widest ? describe(widest.e) : `scrollWidth ${document.documentElement.scrollWidth}` });
    }

    // on screen: a skip link parked above the page (until it is focused) is not a target yet
    const onScreen = (e: Element) => {
      const r = e.getBoundingClientRect();
      return r.bottom > 0 && r.right > 0 && r.left < vw;
    };
    const interactive = all.filter((e) =>
      visible(e) && onScreen(e) && (e.matches('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [role=switch]'))
      && !e.closest('[aria-hidden=true]'));

    // 4. nothing cut: a control clipped by an ancestor that hides overflow
    const parentOf = (el: Element): Element | null =>
      (el as HTMLElement).assignedSlot ?? el.parentElement ?? ((el.getRootNode() as ShadowRoot).host ?? null);
    const clipped = new Set<string>();
    for (const el of interactive) {
      const r = el.getBoundingClientRect();
      for (let a = parentOf(el), depth = 0; a && depth < 25; a = parentOf(a), depth++) {
        const cs = getComputedStyle(a);
        if (!/(hidden|clip)/.test(cs.overflowX + cs.overflowY)) continue;
        const ar = a.getBoundingClientRect();
        // scroll containers are fine (the user can scroll to it): only clip-without-scroll counts
        if (/(auto|scroll)/.test(cs.overflowX + cs.overflowY)) break;
        const cutX = r.left < ar.left - 2 || r.right > ar.right + 2;
        const cutY = r.top < ar.top - 2 || r.bottom > ar.bottom + 2;
        if ((cutX || cutY) && ar.width > 0 && ar.height > 0 && r.width < ar.width * 3) {
          clipped.add(describe(el));
        }
        break;
      }
    }
    for (const s of Array.from(clipped).slice(0, 5)) out.push({ check: 'cut', rule: 'control-clipped', sample: s });

    // 6. overlapping content: two pieces of text or two controls drawn on top of each other (the
    // Aura "columns overlap in dark mode" class of defect). Content boxes = controls + elements that
    // own a text node; pairs where neither contains the other (composed tree) and the boxes cross by
    // more than 6px on both axes. Overlays, fixed/sticky chrome and decorations are left out.
    const composedContains = (a: Element, b: Element) => {
      for (let n: Element | null = b; n; n = parentOf(n)) if (n === a) return true;
      return false;
    };
    const inChrome = (e: Element) => {
      for (let n: Element | null = e, i = 0; n && i < 30; n = parentOf(n), i++) {
        const pos = getComputedStyle(n).position;
        if (pos === 'fixed' || pos === 'sticky' || pos === 'absolute') return true;
        if (n.matches('[role=dialog], [role=tooltip], [role=menu], [role=listbox], [popover], vaadin-tooltip-overlay')) return true;
      }
      return false;
    };
    const ownsText = (e: Element) => Array.from(e.childNodes).some((c) => c.nodeType === 3 && (c.nodeValue ?? '').trim().length > 1);
    const boxes = all
      .filter((e) => visible(e) && onScreen(e) && (ownsText(e) || interactive.includes(e)))
      .filter((e) => !inChrome(e))
      .slice(0, 1500)
      .map((e) => ({ e, r: e.getBoundingClientRect() }))
      .sort((a, b) => a.r.top - b.r.top);
    const overlaps = new Set<string>();
    for (let i = 0; i < boxes.length && overlaps.size < 5; i++) {
      const a = boxes[i];
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        if (b.r.top >= a.r.bottom - 6) break;
        const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (x <= 6 || y <= 6) continue;
        if (composedContains(a.e, b.e) || composedContains(b.e, a.e)) continue;
        overlaps.add(`${describe(a.e)} × ${describe(b.e)}`);
        if (overlaps.size >= 5) break;
      }
    }
    for (const o of overlaps) out.push({ check: 'overlap', rule: 'content-overlaps', sample: o });

    // 7. cut labels: a button, tab, menu entry, field label or heading whose own text does not fit
    // (ellipsis or clipping). Grid cells are left out: they truncate by design.
    const cutText = new Set<string>();
    for (const e of all) {
      if (cutText.size >= 5) break;
      if (!e.matches('button, [role=button], [role=tab], [role=menuitem], label, h1, h2, h3, h4, h5, h6, [part=label]')) continue;
      if (!visible(e) || !onScreen(e) || e.closest('[role=gridcell], [role=cell], td, th')) continue;
      const el = e as HTMLElement;
      const cs = getComputedStyle(el);
      const clips = cs.textOverflow === 'ellipsis' || /(hidden|clip)/.test(cs.overflowX);
      if (clips && el.scrollWidth > el.clientWidth + 2 && (el.innerText || '').trim()) cutText.add(describe(e));
    }
    for (const c of cutText) out.push({ check: 'cut', rule: 'label-truncated', sample: c });

    // 5. targets on a phone (WCAG 2.5.8: 24×24, inline links in text excepted)
    if (phone) {
      // the target is the control the user sees: an input slotted into a design-system field
      // (vaadin-text-field, ui5-input…) is hit through its host's box, so measure the nearest
      // custom-element ancestor (≤ 3 hops) when it is bigger
      const targetBox = (e: Element) => {
        let r = e.getBoundingClientRect();
        for (let a = parentOf(e), i = 0; a && i < 3; a = parentOf(a), i++) {
          if (!a.tagName.includes('-')) continue;
          const ar = a.getBoundingClientRect();
          if (ar.width >= r.width && ar.height >= r.height) r = ar;
          break;
        }
        return r;
      };
      const small = interactive.filter((e) => {
        const r = targetBox(e);
        if (r.width >= 24 && r.height >= 24) return false;
        if (e.matches('a') && e.parentElement && /^(P|LI|SPAN|TD)$/.test(e.parentElement.tagName)) return false;
        if (e.matches('input[type=checkbox], input[type=radio]') ) return false; // their label is the target
        return true;
      });
      for (const e of small.slice(0, 5)) out.push({ check: 'targets', rule: 'target-under-24px', sample: describe(e) });
    }
    return out;
  }, { phone, FAILURE_TEXTS });
}

/** axe-core, WCAG 2.2 AA: colour contrast is "readable", the rest "a11y". */
export async function axeFindings(page: Page): Promise<Finding[]> {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return result.violations.map((v) => ({
    check: v.id === 'color-contrast' ? 'readable' : 'a11y',
    rule: v.id,
    sample: `${v.nodes.length}× ${(v.nodes[0]?.html ?? '').replace(/\s+/g, ' ').slice(0, 100)}`,
  }));
}
