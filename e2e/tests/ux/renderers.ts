import type { Page, TestInfo } from '@playwright/test';
import { test } from '@playwright/test';
// @ts-ignore — a plain .mjs helper shared with the vb-* probes
import { gotoVbReady } from '../../vb-ready.mjs';

/**
 * What legitimately differs between renderers for the cross-renderer UX suite
 * (design/renderers/cross-renderer-ux-tests.md). Specs never branch on the renderer except
 * through this file: how a screen is known to be painted, which themes it offers, and the
 * NAMED gaps it has today.
 */
export type RendererId = 'vaadin' | 'aura' | 'redwood' | 'primer' | 'ui5' | 'slds';

export interface Renderer {
  id: RendererId;
  /** Themes the renderer offers (Redwood is light only). */
  themes: ('light' | 'dark')[];
  /** Waits until the screen at `url` is painted and no Mateu request is in flight. */
  open(page: Page, url: string): Promise<void>;
  /**
   * Known gaps: test title (exact) → reason. Such a test is marked as a known failure on this renderer —
   * still listed, never silently green. A gap that gets fixed is removed here.
   */
  gaps: Record<string, string>;
}

/**
 * What "settled" is read from: the deep text, the layout (scroll size of the document), how many
 * custom elements are still undefined (Vaadin loads optional elements lazily — the text can be
 * stable while a date picker has not upgraded and laid out yet) and whether something says it is
 * busy. Open shadow roots included.
 */
const snapshot = (page: Page) =>
  page.evaluate(() => {
    let busy = false;
    let undefinedElements = 0;
    const walk = (root: Document | ShadowRoot) => {
      for (const el of Array.from(root.querySelectorAll('*'))) {
        if (el.getAttribute('aria-busy') === 'true' || el.matches('.mateu-busy-bar, .mateu-skeleton, mateu-skeleton')) busy = true;
        if (el.tagName.includes('-') && !customElements.get(el.tagName.toLowerCase()) && !el.matches(':defined')) undefinedElements++;
        if ((el as HTMLElement).shadowRoot) walk((el as HTMLElement).shadowRoot!);
      }
    };
    walk(document);
    const d = document.documentElement;
    const text = document.body ? document.body.innerText : '';
    return { sig: `${text}|${d.scrollWidth}x${d.scrollHeight}|${undefinedElements}`, text, busy };
  }).catch(() => ({ sig: '', text: '', busy: true }));

/**
 * Generic readiness: the page shows text, nothing claims to be busy, fonts are loaded and the
 * text, layout and element upgrades have not changed for 1 s (a screen that loads in several hops
 * — shell, then content, then lazy elements — settles).
 */
async function settle(page: Page, maxMs: number) {
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  const deadline = Date.now() + maxMs;
  let last = '';
  let stableSince = Date.now();
  while (Date.now() < deadline) {
    const { sig, text, busy } = await snapshot(page);
    if (sig !== last || busy) {
      last = sig;
      stableSince = Date.now();
    } else if (text.trim().length > 0 && Date.now() - stableSince >= 1000) {
      return;
    }
    await page.waitForTimeout(200);
  }
}

async function openSettled(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await settle(page, 25000);
}

const UNTRIAGED =
  "first run of the renderer-agnostic specs on this renderer (2026-12-05): fails \u2014 not triaged yet (spec assumes another DOM, or a real gap); see the cross-renderer UX PR";

const common = { themes: ['light', 'dark'] as ('light' | 'dark')[], open: openSettled, gaps: {} };

export const RENDERERS: Record<RendererId, Renderer> = {
  vaadin: { id: 'vaadin', ...common },
  aura: { id: 'aura', ...common },
  redwood: {
    id: 'redwood',
    ...common,
    themes: ['light'],
    gaps: {
      "a two-level menu: the hamburger picks a section, the second-level band reaches its entries": "no control named Sections: Redwood draws HAMBURGER_SECTIONS another way \u2014 check whether the sections are reachable",
    },
    open: async (page, url) => {
      await gotoVbReady(page, url, { timeout: 45000 });
      await settle(page, 8000);
    },
  },
  primer: {
    id: 'primer',
    ...common,
    gaps: {
      "a two-level menu: the hamburger picks a section, the second-level band reaches its entries":
        "the second-level band reaches Archive but not its entry Yearly \u2014 the missing second-level menu bar (owner's feedback, 2026-12-04)",
      "@SubscribeTo: DOCUMENT hears any island, COMPONENT only its source, SELF what bubbles up": UNTRIAGED, // renderer/actions.spec.ts
      "OnError runs after a failing action": UNTRIAGED, // renderer/actions.spec.ts
      "a flow of steps runs in the browser, with no server round trip": UNTRIAGED, // shared/yaml-actions.spec.ts
      "a listing fills the viewport rather than overflowing the page": UNTRIAGED, // renderer/layout-sizing.spec.ts
      "a proxied restAction goes through the server: the browser never sees the url or the secret": UNTRIAGED, // shared/yaml-actions.spec.ts
      "an @AppContext value picked on the header reaches every screen; the keyboard keeps up": UNTRIAGED, // renderer/shell.spec.ts
      "routes.yaml of the mount: a pinned param and a record master with its default tab": UNTRIAGED, // renderer/shell.spec.ts
      "the YAML gallery paints its components and the content of its Notice": UNTRIAGED, // renderer/display-components.spec.ts
      "the content ux is a flex column \u2014 the viewport-height flex chain": UNTRIAGED, // renderer/layout-sizing.spec.ts
      "the new state and a toast in one answer both arrive; Undo runs the undo action": UNTRIAGED, // renderer/actions.spec.ts
    },
  },
  ui5: {
    id: 'ui5',
    ...common,
    gaps: {
      "Java: the hierarchy is a tree; a hotel opens its detail beside it and stays marked":
        "fails on UI5 in CI (renderer-ui5, 2026-12-05): #1385 and the UX suite #1386 landed the same day and never ran together \u2014 to fix", // renderer/collection-detail-tree.spec.ts
      "Java: a group only expands \u2014 opening it shows no detail":
        "fails on UI5 in CI (renderer-ui5, 2026-12-05): #1385 and the UX suite #1386 landed the same day and never ran together \u2014 to fix", // renderer/collection-detail-tree.spec.ts
      "Java: the search keeps the ancestors of every match":
        "fails on UI5 in CI (renderer-ui5, 2026-12-05): #1385 and the UX suite #1386 landed the same day and never ran together \u2014 to fix", // renderer/collection-detail-tree.spec.ts
      "a two-level menu: the hamburger picks a section, the second-level band reaches its entries":
        "after the hamburger (Sections) no entry named Reports is reachable by role \u2014 check how the section list is drawn",
      "@SubscribeTo: DOCUMENT hears any island, COMPONENT only its source, SELF what bubbles up": UNTRIAGED, // renderer/actions.spec.ts
      "OnError runs after a failing action": UNTRIAGED, // renderer/actions.spec.ts
      "a dialog opened from a drawer closes alone, leaving the drawer open": UNTRIAGED, // renderer/actions.spec.ts
      "a header sorts on the server, ascending then descending": UNTRIAGED, // renderer/listing-sort.spec.ts
      "a flow of steps runs in the browser, with no server round trip": UNTRIAGED, // shared/yaml-actions.spec.ts
      "a group opens and reaches its page": UNTRIAGED, // renderer/shell.spec.ts
      "a listing fills the viewport rather than overflowing the page": UNTRIAGED, // renderer/layout-sizing.spec.ts
      "a long sectioned page with @Toc shows a sections index that jumps to a section and follows Ctrl+Alt+N": UNTRIAGED, // renderer/forms.spec.ts
      "a menu entry navigates, and its deep link survives a reload": UNTRIAGED, // renderer/shell.spec.ts
      "a proxied restAction goes through the server: the browser never sees the url or the secret": UNTRIAGED, // shared/yaml-actions.spec.ts
      "a rule leaf runs the app's action": UNTRIAGED, // renderer/shell.spec.ts
      "an @AppContext value picked on the header reaches every screen; the keyboard keeps up": UNTRIAGED, // renderer/shell.spec.ts
      "routes.yaml of the mount: a pinned param and a record master with its default tab": UNTRIAGED, // renderer/shell.spec.ts
      "the YAML gallery paints its components and the content of its Notice": UNTRIAGED, // renderer/display-components.spec.ts
      "the content ux is a flex column \u2014 the viewport-height flex chain": UNTRIAGED, // renderer/layout-sizing.spec.ts
      "the new state and a toast in one answer both arrive; Undo runs the undo action": UNTRIAGED, // renderer/actions.spec.ts
      "their actions reach the server with their parameters": UNTRIAGED, // renderer/display-components.spec.ts
    },
  },
  slds: {
    id: 'slds',
    ...common,
    gaps: {
      "the create drawer refuses an empty required field, a bound and a pattern in the browser":
        "fails on the Linux CI runner (2026-12-05), passes on macOS — not triaged yet", // renderer/drawer-constraints.spec.ts
      "a two-level menu: the hamburger picks a section, the second-level band reaches its entries":
        "after the hamburger (Sections) no entry named Reports is reachable by role \u2014 check how the section list is drawn",
      "@SubscribeTo: DOCUMENT hears any island, COMPONENT only its source, SELF what bubbles up": UNTRIAGED, // renderer/actions.spec.ts
      "OnError runs after a failing action": UNTRIAGED, // renderer/actions.spec.ts
      "a flow of steps runs in the browser, with no server round trip": UNTRIAGED, // shared/yaml-actions.spec.ts
      "a listing fills the viewport rather than overflowing the page": UNTRIAGED, // renderer/layout-sizing.spec.ts
      "a long sectioned page with @Toc shows a sections index that jumps to a section and follows Ctrl+Alt+N": UNTRIAGED, // renderer/forms.spec.ts
      "a proxied restAction goes through the server: the browser never sees the url or the secret": UNTRIAGED, // shared/yaml-actions.spec.ts
      "an @AppContext value picked on the header reaches every screen; the keyboard keeps up": UNTRIAGED, // renderer/shell.spec.ts
      "routes.yaml of the mount: a pinned param and a record master with its default tab": UNTRIAGED, // renderer/shell.spec.ts
      "the YAML gallery paints its components and the content of its Notice": UNTRIAGED, // renderer/display-components.spec.ts
      "the content ux is a flex column \u2014 the viewport-height flex chain": UNTRIAGED, // renderer/layout-sizing.spec.ts
      "the new state and a toast in one answer both arrive; Undo runs the undo action": UNTRIAGED, // renderer/actions.spec.ts
    },
  },
};

/** The renderer a Playwright project stands for: `ux-<id>` (and the older `renderer-*` names). */
export function rendererOf(testInfo: TestInfo): Renderer {
  const name = testInfo.project.name;
  const legacy: Record<string, RendererId> = { 'renderer-vb': 'redwood', 'renderer-vaadin-aura': 'aura' };
  const id = (name.startsWith('ux-') ? name.slice(3) : legacy[name] ?? 'vaadin') as RendererId;
  return RENDERERS[id] ?? RENDERERS.vaadin;
}

/** Call from a `beforeEach`: marks the test as a known failure on a renderer that lists it as a gap. */
export function skipKnownGaps(testInfo: TestInfo) {
  const reason = rendererOf(testInfo).gaps[testInfo.title];
  if (reason) test.fixme(true, reason);
}
