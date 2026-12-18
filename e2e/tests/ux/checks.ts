import type { Page } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

/**
 * Layer A checks of the cross-renderer UX suite. Each returns FINDINGS: `{ check, rule, sample }`.
 * A finding's identity (for the ratchet) is check + rule; `sample` is for the human reading it.
 */
export interface Finding { check: string; rule: string; sample: string }

/** Texts the framework shows when a screen did not render. */
const FAILURE_TEXTS = ['Not found.', 'Unsupported component', 'is not supported by', 'Something went wrong', 'Page not found', 'Route not found'];

/**
 * Everything measured inside the page in one pass (walks open shadow roots). The probe runs in the
 * browser, so it is ONE self-contained function: each check is a small function inside it.
 */
export function domFindings(page: Page, phone: boolean): Promise<Finding[]> {
  return page.evaluate(({ phone, FAILURE_TEXTS }) => {
    type F = { check: string; rule: string; sample: string };
    const vw = document.documentElement.clientWidth;
    const all: Element[] = [];
    const texts: string[] = [];

    const collectTexts = (root: Document | ShadowRoot) => {
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const parent = (n as Text).parentElement;
        const skipped = parent && /^(STYLE|SCRIPT|TEMPLATE)$/.test(parent.tagName);
        if (!skipped && n.nodeValue?.trim()) texts.push(n.nodeValue);
      }
    };
    const walk = (root: Document | ShadowRoot) => {
      for (const el of Array.from(root.querySelectorAll('*'))) {
        all.push(el);
        const shadow = (el as HTMLElement).shadowRoot;
        if (shadow) walk(shadow);
      }
      collectTexts(root);
    };
    const describe = (el: Element) => {
      const label = (el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.getAttribute('title') || '')
        .trim().replace(/\s+/g, ' ').slice(0, 40);
      const type = el.getAttribute('type') ? '[' + el.getAttribute('type') + ']' : '';
      const role = el.getAttribute('role') ? '[role=' + el.getAttribute('role') + ']' : '';
      const named = label ? ' "' + label + '"' : '';
      return el.tagName.toLowerCase() + type + role + named;
    };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
    };
    // on screen: a skip link parked above the page (until it is focused) is not a target yet
    const onScreen = (e: Element) => {
      const r = e.getBoundingClientRect();
      return r.bottom > 0 && r.right > 0 && r.left < vw;
    };
    const parentOf = (el: Element): Element | null =>
      (el as HTMLElement).assignedSlot ?? el.parentElement ?? ((el.getRootNode() as ShadowRoot).host ?? null);

    // 1. renders
    const renders = (): F[] => {
      const out: F[] = [];
      const joined = texts.join(' ');
      for (const f of FAILURE_TEXTS) if (joined.includes(f)) out.push({ check: 'renders', rule: 'failure-text', sample: f });
      if (all.some((e) => e.tagName === 'MATEU-UNSUPPORTED')) out.push({ check: 'renders', rule: 'unsupported-placeholder', sample: 'mateu-unsupported' });
      if (joined.trim().length < 5) out.push({ check: 'renders', rule: 'blank', sample: 'no text on screen' });
      return out;
    };

    // 3. sideways overflow (document level: the user can scroll sideways)
    const overflow = (): F[] => {
      const scrollWidth = document.documentElement.scrollWidth;
      if (scrollWidth <= vw + 1) return [];
      const widest = all
        .filter((e) => visible(e) && getComputedStyle(e).position !== 'fixed')
        .map((e) => ({ e, right: e.getBoundingClientRect().right }))
        .filter((x) => x.right > vw + 1)
        .sort((a, b) => b.right - a.right)[0];
      return [{ check: 'overflow', rule: 'page-scrolls-sideways', sample: widest ? describe(widest.e) : 'scrollWidth ' + scrollWidth }];
    };

    walk(document);
    const interactive = all.filter((e) =>
      visible(e) && onScreen(e)
      && e.matches('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [role=switch]')
      && !e.closest('[aria-hidden=true]'));

    // 4. nothing cut: a control clipped by the nearest ancestor that hides overflow without scrolling
    const isClipped = (el: Element) => {
      const r = el.getBoundingClientRect();
      for (let a = parentOf(el), depth = 0; a && depth < 25; a = parentOf(a), depth++) {
        const cs = getComputedStyle(a);
        const flow = cs.overflowX + cs.overflowY;
        if (!/(hidden|clip)/.test(flow)) continue;
        if (/(auto|scroll)/.test(flow)) return false; // a scroll container: the user can scroll to it
        const ar = a.getBoundingClientRect();
        const cut = r.left < ar.left - 2 || r.right > ar.right + 2 || r.top < ar.top - 2 || r.bottom > ar.bottom + 2;
        return cut && ar.width > 0 && ar.height > 0 && r.width < ar.width * 3;
      }
      return false;
    };
    const clippedControls = (): F[] => Array.from(new Set(interactive.filter(isClipped).map(describe)))
      .slice(0, 5)
      .map((sample) => ({ check: 'cut', rule: 'control-clipped', sample }));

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
    type Box = { e: Element; r: DOMRect };
    const crossing = (a: Box, b: Box) => {
      const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      return x > 6 && y > 6 && !composedContains(a.e, b.e) && !composedContains(b.e, a.e);
    };
    const overlaps = (): F[] => {
      const boxes: Box[] = all
        .filter((e) => visible(e) && onScreen(e) && (ownsText(e) || interactive.includes(e)) && !inChrome(e))
        .slice(0, 1500)
        .map((e) => ({ e, r: e.getBoundingClientRect() }))
        .sort((a, b) => a.r.top - b.r.top);
      const found = new Set<string>();
      for (let i = 0; i < boxes.length && found.size < 5; i++) {
        // boxes are sorted by top: stop at the first one starting below this one's bottom
        for (let j = i + 1; j < boxes.length && boxes[j].r.top < boxes[i].r.bottom - 6 && found.size < 5; j++) {
          if (crossing(boxes[i], boxes[j])) found.add(describe(boxes[i].e) + ' × ' + describe(boxes[j].e));
        }
      }
      return Array.from(found).map((sample) => ({ check: 'overlap', rule: 'content-overlaps', sample }));
    };

    // 7. cut labels: a button, tab, menu entry, field label or heading whose own text does not fit
    // (ellipsis or clipping). Grid cells are left out: they truncate by design.
    const labelCut = (e: Element) => {
      if (!e.matches('button, [role=button], [role=tab], [role=menuitem], label, h1, h2, h3, h4, h5, h6, [part=label]')) return false;
      if (!visible(e) || !onScreen(e) || e.closest('[role=gridcell], [role=cell], td, th')) return false;
      const el = e as HTMLElement;
      const cs = getComputedStyle(el);
      const clips = cs.textOverflow === 'ellipsis' || /(hidden|clip)/.test(cs.overflowX);
      return clips && el.scrollWidth > el.clientWidth + 2 && Boolean((el.innerText || '').trim());
    };
    const truncatedLabels = (): F[] => Array.from(new Set(all.filter(labelCut).map(describe)))
      .slice(0, 5)
      .map((sample) => ({ check: 'cut', rule: 'label-truncated', sample }));

    // 5. targets on a phone (WCAG 2.5.8: 24×24, inline links in text excepted). The target is the
    // control the user sees: an input slotted into a design-system field (vaadin-text-field,
    // ui5-input…) is hit through its host's box, so the nearest custom-element ancestor (≤ 3 hops)
    // counts when it is bigger.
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
    const tooSmall = (e: Element) => {
      const r = targetBox(e);
      if (r.width >= 24 && r.height >= 24) return false;
      if (e.matches('a') && e.parentElement && /^(P|LI|SPAN|TD)$/.test(e.parentElement.tagName)) return false;
      return !e.matches('input[type=checkbox], input[type=radio]'); // their label is the target
    };
    const smallTargets = (): F[] => phone
      ? interactive.filter(tooSmall).slice(0, 5).map((e) => ({ check: 'targets', rule: 'target-under-24px', sample: describe(e) }))
      : [];

    // 6. the page header is not a box at rest (3.0.19 field report, Aura): a record page's pinned
    // header painted the base colour, narrower than the page, over a canvas of another colour. With
    // the page scrolled to the top it reads like a listing's header — no background of its own.
    const opaque = (c: string) => {
      const m = /rgba?\(([^)]+)\)/.exec(c);
      if (!m) return false;
      const parts = m[1].split(/[ ,/]+/).filter(Boolean);
      return parts.length < 4 || Number(parts[3]) > 0.05;
    };
    const headerBands = (): F[] => {
      // only on the record pages added for it: listing headers elsewhere are a renderer's choice
      if (!/\/record-shell/.test(location.pathname)) return [];
      const scroller = document.scrollingElement;
      if (scroller && scroller.scrollTop > 0) return [];
      return all
        .filter((e) => e.matches('.page-header-wrap, .mateu-page-header-wrap') && visible(e))
        .filter((e) => opaque(getComputedStyle(e).backgroundColor))
        .slice(0, 1)
        .map((e) => ({ check: 'header', rule: 'header-band-at-rest', sample: describe(e) }));
    };

    return [...renders(), ...overflow(), ...clippedControls(), ...overlaps(), ...truncatedLabels(), ...smallTargets(), ...headerBands()];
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
    sample: v.nodes.length + '× ' + (v.nodes[0]?.html ?? '').replace(/\s+/g, ' ').slice(0, 100),
  }));
}
