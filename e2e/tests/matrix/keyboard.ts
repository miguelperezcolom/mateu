import type { ElementHandle, Page } from '@playwright/test';
import type { Finding } from '../ux/checks';

/**
 * Keyboard-only use, measured the same way on every renderer (conformance/matrix/README.md):
 *
 * - `unreachable`: a visible, enabled control the Tab key never reaches (only judged when the walk
 *   came back to where it started, i.e. it saw the whole cycle);
 * - `trap` (WCAG 2.1.2): Tab stops moving — focus stays on one element for 3 presses running;
 * - `focus-invisible` (2.4.7): the focused control looks exactly like the unfocused one (pixel
 *   comparison of its box, focused vs blurred — no style heuristics, so it works on every DS);
 * - `focus-obscured` (2.4.11): the focused control is entirely covered by something else (a sticky
 *   header, a footer bar, a toast).
 *
 * The deep active element is followed through open shadow roots.
 */
const MAX_STOPS = 80;

type Stop = { key: string; desc: string; box: { x: number; y: number; width: number; height: number } | null; obscured: boolean };

/** The element that has focus, through shadow roots, described; plus whether it is covered. */
async function activeStop(page: Page): Promise<{ stop: Stop; handle: ElementHandle | null }> {
  const handle = await page.evaluateHandle(() => {
    let a: Element | null = document.activeElement;
    while (a && (a as HTMLElement).shadowRoot && (a as HTMLElement).shadowRoot!.activeElement) a = (a as HTMLElement).shadowRoot!.activeElement;
    const focused = a && a !== document.body && a !== document.documentElement ? a : null;
    const w = window as unknown as { __matrixStops?: Element[] };
    if (focused) (w.__matrixStops ??= []).push(focused);
    return focused;
  });
  const el = handle.asElement();
  if (!el) return { stop: { key: 'body', desc: 'body', box: null, obscured: false }, handle: null };
  const info = await el.evaluate((e) => {
    const parentOf = (n: Element): Element | null => (n as HTMLElement).assignedSlot ?? n.parentElement ?? ((n.getRootNode() as ShadowRoot).host ?? null);
    // the box the user sees: a slotted input's design-system host when it is bigger (≤ 3 hops)
    let r = e.getBoundingClientRect();
    let host: Element = e;
    for (let a = parentOf(e), i = 0; a && i < 3; a = parentOf(a), i++) {
      if (!a.tagName.includes('-')) continue;
      const ar = a.getBoundingClientRect();
      if (ar.width >= r.width && ar.height >= r.height && ar.width < window.innerWidth * 0.9) { r = ar; host = a; }
      break;
    }
    const label = (e.getAttribute('aria-label') || (e as HTMLElement).innerText || e.getAttribute('title') || e.getAttribute('name') || '')
      .trim().replace(/\s+/g, ' ').slice(0, 40);
    const desc = e.tagName.toLowerCase() + (e.getAttribute('role') ? `[role=${e.getAttribute('role')}]` : '') + (label ? ` "${label}"` : '');
    // path from the document: a stable identity across presses
    const path: string[] = [];
    for (let n: Element | null = e; n; n = parentOf(n)) {
      const p = n.parentElement ?? (n.getRootNode() as ShadowRoot).host;
      const idx = p ? Array.from((n.parentElement ? n.parentElement.children : ((n.getRootNode() as ShadowRoot).children ?? []))).indexOf(n) : 0;
      path.push(n.tagName + idx);
    }
    // covered: none of five points of the box hits the element, its host or a descendant/ancestor
    const composedContains = (a: Element, b: Element) => { for (let n: Element | null = b; n; n = parentOf(n)) if (n === a) return true; return false; };
    const deepAt = (x: number, y: number) => {
      let hit: Element | null = document.elementFromPoint(x, y);
      while (hit && (hit as HTMLElement).shadowRoot) {
        const inner = (hit as HTMLElement).shadowRoot!.elementFromPoint(x, y);
        if (!inner || inner === hit) break;
        hit = inner;
      }
      return hit;
    };
    let obscured = false;
    if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) {
      const pts = [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]].map(([fx, fy]) => [r.left + r.width * fx, r.top + r.height * fy]);
      obscured = pts.every(([x, y]) => {
        const hit = deepAt(x, y);
        return hit !== null && !composedContains(hit, e) && !composedContains(e, hit) && !composedContains(host, hit) && !composedContains(hit, host);
      });
    }
    return { key: path.join('/'), desc, box: { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height }, obscured };
  });
  return { stop: info, handle: el };
}

/** Visible, enabled controls the user can operate (light DOM + open shadow roots). */
const reachableControls = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  const walk = (root: Document | ShadowRoot) => {
    for (const el of Array.from(root.querySelectorAll('*'))) {
      const sr = (el as HTMLElement).shadowRoot;
      if (el.matches('button, a[href], input:not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"])')
        && !el.matches(':disabled, [aria-disabled=true], [inert] *') && !el.closest('[aria-hidden=true], [inert]')) {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (r.width >= 1 && r.height >= 1 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05) {
          const label = (el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
          out.push(el.tagName.toLowerCase() + (label ? ` "${label}"` : ''));
        }
      }
      if (sr) walk(sr);
    }
  };
  walk(document);
  return out;
});

/**
 * What the walk reached without stopping on it: a composite widget (a tree, a toolbar, a listbox…)
 * takes ONE Tab stop, its roving item, and the arrows move inside it. Once the walk stopped in one,
 * its container and its other items are reached. Only for the ARIA roles that work that way.
 */
const insideEnteredComposites = (page: Page) => page.evaluate(() => {
  const COMPOSITE = '[role=tree], [role=treegrid], [role=grid], [role=listbox], [role=menu], [role=menubar], [role=tablist], [role=toolbar], [role=radiogroup]';
  const stops = (window as unknown as { __matrixStops?: Element[] }).__matrixStops ?? [];
  const nameOf = (el: Element) => {
    const label = (el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return el.tagName.toLowerCase() + (label ? ` "${label}"` : '');
  };
  const out = new Set<string>();
  for (const stop of stops) {
    const widget = stop.parentElement?.closest(COMPOSITE);
    if (widget) for (const el of [widget, ...Array.from(widget.querySelectorAll('*'))]) out.add(nameOf(el));
  }
  return [...out];
});

const pad = (b: Stop['box'], vw: number) => b && ({
  x: Math.max(0, b.x - 4), y: Math.max(0, b.y - 4),
  width: Math.min(vw, b.width + 8), height: b.height + 8,
});

/** Walks the page with Tab from the top and reports keyboard findings. Leaves focus on the body. */
export async function keyboardFindings(page: Page): Promise<Finding[]> {
  const findings: Finding[] = [];
  const controls = await reachableControls(page);
  if (controls.length === 0) return findings;
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur?.(); window.scrollTo(0, 0); });
  // start from the top of the document, like a user arriving at the page: focusing the body moves
  // the sequential focus navigation starting point there (a click would move it to the click)
  await page.evaluate(() => {
    const b = document.body;
    const had = b.getAttribute('tabindex');
    b.setAttribute('tabindex', '-1');
    b.focus();
    if (had === null) b.removeAttribute('tabindex'); else b.setAttribute('tabindex', had);
  });

  const stops: Stop[] = [];
  const shots = new Map<string, { box: NonNullable<ReturnType<typeof pad>>; focused: Buffer }>();
  const vw = page.viewportSize()?.width ?? 1440;
  let same = 0;
  let cycled = false;
  for (let i = 0; i < Math.min(MAX_STOPS, controls.length * 2 + 5); i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(60);
    const { stop } = await activeStop(page);
    const prev = stops[stops.length - 1];
    if (prev && prev.key === stop.key && stop.key !== 'body') {
      if (++same >= 3) { findings.push({ check: 'keyboard', rule: 'trap', sample: stop.desc }); break; }
    } else same = 0;
    if (stops.length > 2 && stops.some((s) => s.key === stop.key) && stops[0].key === stop.key) { cycled = true; break; }
    if (stop.key === 'body' && stops.length > 0) { cycled = true; break; }
    stops.push(stop);
    if (stop.obscured) findings.push({ check: 'keyboard', rule: 'focus-obscured', sample: stop.desc });
    const clip = pad(stop.box, vw);
    if (clip && clip.width > 2 && clip.height > 2 && !shots.has(stop.key) && shots.size < 25) {
      await page.evaluate((y) => { if (y < window.scrollY || y > window.scrollY + window.innerHeight - 40) window.scrollTo(0, Math.max(0, y - 120)); }, clip.y);
      const focused = await page.screenshot({ clip, animations: 'disabled', caret: 'hide' }).catch(() => null);
      if (focused) shots.set(stop.key, { box: clip, focused });
    }
  }

  // focus visible: the same box, blurred, must look different
  await page.evaluate(() => {
    let a: Element | null = document.activeElement;
    while (a && (a as HTMLElement).shadowRoot?.activeElement) a = (a as HTMLElement).shadowRoot!.activeElement;
    (a as HTMLElement | null)?.blur?.();
    (document.activeElement as HTMLElement | null)?.blur?.();
  });
  await page.mouse.move(0, 0);
  const invisible: string[] = [];
  for (const [key, { box, focused }] of shots) {
    await page.evaluate((y) => { if (y < window.scrollY || y > window.scrollY + window.innerHeight - 40) window.scrollTo(0, Math.max(0, y - 120)); }, box.y);
    const blurred = await page.screenshot({ clip: box, animations: 'disabled', caret: 'hide' }).catch(() => null);
    if (blurred && blurred.equals(focused)) invisible.push(stops.find((s) => s.key === key)?.desc ?? key);
  }
  for (const d of [...new Set(invisible)].slice(0, 5)) findings.push({ check: 'keyboard', rule: 'focus-invisible', sample: d });

  if (cycled) {
    const reached = new Set(stops.map((s) => s.desc));
    const entered = new Set(await insideEnteredComposites(page));
    const missed = [...new Set(controls.filter((c) => !reached.has(c) && !entered.has(c)))];
    // a control drawn by the design system as several elements (a host + its inner input) is
    // reached through one of them: only report when no stop has the same label
    const labels = new Set(stops.map((s) => (/"(.*)"/.exec(s.desc)?.[1] ?? '')).filter(Boolean));
    const really = missed.filter((m) => { const l = /"(.*)"/.exec(m)?.[1]; return l ? !labels.has(l) : false; });
    for (const m of really.slice(0, 5)) findings.push({ check: 'keyboard', rule: 'unreachable', sample: m });
  }
  return findings;
}
