import type { Locator, Page, TestInfo } from '@playwright/test';
import { test } from '@playwright/test';
// @ts-ignore — a plain .mjs helper shared with the vb-* probes
import { gotoVbReady } from '../../vb-ready.mjs';

/**
 * What legitimately differs between renderers for the cross-renderer UX suite
 * (design/renderers/cross-renderer-ux-tests.md). Specs never branch on the renderer except
 * through this file: how a screen is known to be painted, which themes it offers, and the
 * NAMED gaps it has today.
 */
export type RendererId = 'vaadin' | 'aura' | 'redwood' | 'primer' | 'ui5' | 'slds' | 'rn';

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
  /**
   * A MatrixGrid data cell by its accessible name ("<row>, <column>: <value>…"). Default: the
   * `gridcell` of that name. Redwood draws the matrix with JET's oj-data-grid, an ARIA
   * `application` that renders only the cells in view and names each cell's content instead.
   */
  matrixCell?(page: Page, name: string | RegExp): Promise<Locator>;
}

/**
 * What "settled" is read from: the deep text, the layout (scroll size of the document), how many
 * custom elements are still undefined (Vaadin loads optional elements lazily — the text can be
 * stable while a date picker has not upgraded and laid out yet) and whether something says it is
 * busy. Open shadow roots included.
 *
 * Only a busy marker that is on screen counts. Redwood leaves a finished, unrendered (0×0)
 * oj-c-progress-circle under <body> that keeps aria-busy="true"; counting it made every Redwood
 * route wait out the whole settle cap (8 s, twice per route), which on a loaded runner pushed
 * those pages past the test timeout. A box with no area is not something a user sees loading;
 * display: contents hosts have no box of their own and still count.
 */
const snapshot = (page: Page) =>
  page.evaluate(() => {
    let busy = false;
    let undefinedElements = 0;
    const onScreen = (el: Element) => {
      if (getComputedStyle(el).display === 'contents') return true;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const walk = (root: Document | ShadowRoot) => {
      for (const el of Array.from(root.querySelectorAll('*'))) {
        if ((el.getAttribute('aria-busy') === 'true' || el.matches('.mateu-busy-bar, .mateu-skeleton, mateu-skeleton')) && onScreen(el)) busy = true;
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

const common = { themes: ['light', 'dark'] as ('light' | 'dark')[], open: openSettled, gaps: {} };

const REDWOOD_ASKS = 'Redwood asks in a notice of its own inside the drawer or page, which has no cross and does not start on the safe answer (poc/test-patterns.mjs covers it)';

export const RENDERERS: Record<RendererId, Renderer> = {
  vaadin: { id: 'vaadin', ...common },
  aura: { id: 'aura', ...common },
  redwood: {
    id: 'redwood',
    ...common,
    themes: ['light'],
    gaps: {
      'Escape on a drawer with unsaved text asks first (the field still focused)': REDWOOD_ASKS,
      'Escape on a drawer with unsaved text asks first (after leaving the field)': REDWOOD_ASKS,
      'Close on a drawer with unsaved text asks first (the field still focused)': REDWOOD_ASKS,
      'Close on a drawer with unsaved text asks first (after leaving the field)': REDWOOD_ASKS,
      'Cancel on an edited form, then Enter: the draft is kept and the field is where it was': REDWOOD_ASKS,
      'Escape on an untouched drawer, and a saved one, close without asking': 'an Escape pressed while the drawer is still opening is not heard; the next one closes it',
    },
    open: async (page, url) => {
      await gotoVbReady(page, url, { timeout: 45000 });
      await settle(page, 8000);
    },
    matrixCell: async (page, name) => {
      const grid = page.locator('oj-data-grid').first();
      const cell = grid.locator('.oj-datagrid-cell').filter({ has: page.getByLabel(name) }).first();
      // the grid renders the columns in view (and a few more): scroll right until the cell exists
      for (let i = 0; i < 12 && (await cell.count()) === 0; i++) {
        await grid.evaluate((g) => {
          const body = g.querySelector('.oj-datagrid-databody') as HTMLElement | null;
          if (body) body.scrollLeft += Math.max(200, body.clientWidth * 0.6);
        });
        await page.waitForTimeout(300);
      }
      return cell;
    },
  },
  primer: {
    id: 'primer',
    ...common,
    gaps: {
      'a click on any cell of a row of a list in a tab opens it': 'the React renderers open a row of a list in a tab by its link only',
    },
  },
  ui5: {
    id: 'ui5',
    ...common,
    gaps: {
      'a click on any cell of a row of a list in a tab opens it': 'the React renderers open a row of a list in a tab by its link only',
    },
  },
  slds: {
    id: 'slds',
    ...common,
    gaps: {
      'a click on any cell of a row of a list in a tab opens it': 'the React renderers open a row of a list in a tab by its link only',
    },
  },
  // React Native through its web build (react-native-web), in direct mode: `?route=` picks the screen
  // (App.tsx). Used by the conformance matrix (conformance/matrix/README.md), not by the ux-* projects.
  rn: {
    id: 'rn',
    ...common,
    themes: ['light'],
    open: async (page, url) => {
      const u = new URL(url);
      await openSettled(page, `${u.origin}/?route=${encodeURIComponent(u.pathname)}`);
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
  // UX_IGNORE_GAPS=true runs the gaps too (to triage them)
  if (process.env.UX_IGNORE_GAPS === 'true') return;
  const reason = rendererOf(testInfo).gaps[testInfo.title];
  if (reason) test.fixme(true, reason);
}
