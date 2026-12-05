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
   * Known gaps: test title (exact) → reason. Such a test is marked `fixme` on this renderer —
   * still listed, never silently green. A gap that gets fixed is removed here.
   */
  gaps: Record<string, string>;
}

/** Deep text of the page (open shadow roots included) + whether something says it is busy. */
const snapshot = (page: Page) =>
  page.evaluate(() => {
    const parts: string[] = [];
    let busy = false;
    const walk = (root: Document | ShadowRoot) => {
      for (const el of Array.from(root.querySelectorAll('*'))) {
        if (el.getAttribute('aria-busy') === 'true' || el.matches('.mateu-busy-bar, .mateu-skeleton, mateu-skeleton')) busy = true;
        if ((el as HTMLElement).shadowRoot) walk((el as HTMLElement).shadowRoot!);
      }
    };
    walk(document);
    parts.push(document.body ? document.body.innerText : '');
    return { text: parts.join('\n'), busy };
  }).catch(() => ({ text: '', busy: true }));

/**
 * Generic readiness: the page shows text, nothing claims to be busy, and the text has not
 * changed for 800 ms (a screen that loads in several hops — shell, then content — settles).
 */
async function openSettled(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const deadline = Date.now() + 25000;
  let last = '';
  let stableSince = Date.now();
  while (Date.now() < deadline) {
    const { text, busy } = await snapshot(page);
    if (text !== last || busy) {
      last = text;
      stableSince = Date.now();
    } else if (text.trim().length > 0 && Date.now() - stableSince >= 800) {
      return;
    }
    await page.waitForTimeout(200);
  }
}

const common = { themes: ['light', 'dark'] as ('light' | 'dark')[], open: openSettled, gaps: {} };

export const RENDERERS: Record<RendererId, Renderer> = {
  vaadin: { id: 'vaadin', ...common },
  aura: { id: 'aura', ...common },
  redwood: {
    id: 'redwood',
    ...common,
    themes: ['light'],
    open: async (page, url) => {
      await gotoVbReady(page, url, { timeout: 45000 });
      await openSettledAfterLoad(page);
    },
  },
  primer: { id: 'primer', ...common },
  ui5: { id: 'ui5', ...common },
  slds: { id: 'slds', ...common },
};

async function openSettledAfterLoad(page: Page) {
  let last = '';
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const { text } = await snapshot(page);
    if (text === last && text.trim()) return;
    last = text;
    await page.waitForTimeout(400);
  }
}

/** The renderer a Playwright project stands for: `ux-<id>` (and the older `renderer-*` names). */
export function rendererOf(testInfo: TestInfo): Renderer {
  const name = testInfo.project.name;
  const id = (
    name.startsWith('ux-') ? name.slice(3)
      : name === 'renderer-vb' ? 'redwood'
        : name === 'renderer-vaadin-aura' ? 'aura'
          : 'vaadin'
  ) as RendererId;
  return RENDERERS[id] ?? RENDERERS.vaadin;
}

/** Call from a `beforeEach`: marks the test `fixme` on a renderer that has it as a known gap. */
export function skipKnownGaps(testInfo: TestInfo) {
  const reason = rendererOf(testInfo).gaps[testInfo.title];
  if (reason) test.fixme(true, reason);
}
