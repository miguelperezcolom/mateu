import type { Page } from '@playwright/test';
import type { Finding } from '../ux/checks';
import { domFindings } from '../ux/checks';

/**
 * WCAG checks beyond axe that the matrix adds to the UX suite's geometry checks
 * (conformance/matrix/README.md):
 *
 * - text spacing (1.4.12): the user's spacing overrides (line height 1.5, letter 0.12em, word
 *   0.16em, paragraph 2em — W3C's test values) pushed into the document AND every open shadow root;
 *   then nothing may be cut, overlap or scroll sideways that did not before;
 * - reduced motion (2.3.3): with prefers-reduced-motion, nothing keeps animating for ever (an
 *   indeterminate progress indicator excepted).
 */
const SPACING_CSS = `*:not(svg *) { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
p { margin-bottom: 2em !important; }`;

export async function textSpacingFindings(page: Page, phone: boolean, before: Finding[]): Promise<Finding[]> {
  await page.evaluate((css) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    const apply = (root: Document | ShadowRoot) => {
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
      for (const el of Array.from(root.querySelectorAll('*'))) if ((el as HTMLElement).shadowRoot) apply((el as HTMLElement).shadowRoot!);
    };
    apply(document);
  }, SPACING_CSS);
  await page.waitForTimeout(400);
  const had = new Set(before.map((f) => `${f.check}|${f.rule}`));
  return (await domFindings(page, phone))
    .filter((f) => ['overflow', 'cut', 'overlap'].includes(f.check) && !had.has(`${f.check}|${f.rule}`))
    .map((f) => ({ check: 'text-spacing', rule: f.rule, sample: f.sample }));
}

export async function motionFindings(page: Page): Promise<Finding[]> {
  const endless = await page.evaluate(() => {
    const parentOf = (n: Element): Element | null => (n as HTMLElement).assignedSlot ?? n.parentElement ?? ((n.getRootNode() as ShadowRoot).host ?? null);
    const progress = (e: Element | null) => { for (let n = e; n; n = parentOf(n)) if (n.matches('[role=progressbar], [aria-busy=true], vaadin-progress-bar, oj-c-progress-circle, oj-c-progress-bar, ui5-busy-indicator, .slds-spinner')) return true; return false; };
    return document.getAnimations()
      .filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity)
      .map((a) => (a.effect as KeyframeEffect | null)?.target ?? null)
      .filter((t) => t && !progress(t))
      .map((t) => (t as Element).tagName.toLowerCase() + ((t as Element).className && typeof (t as Element).className === 'string' ? '.' + String((t as Element).className).split(' ')[0] : ''));
  }).catch(() => [] as string[]);
  return [...new Set(endless)].slice(0, 3).map((sample) => ({ check: 'motion', rule: 'endless-animation-with-reduced-motion', sample }));
}

/** Noise a browser prints that is not the renderer's fault (kept short and explained). */
const CONSOLE_NOISE: RegExp[] = [
  /favicon\.ico/, // the SUT has no favicon on every mount
  /tile\.openstreetmap\.org|basemaps\.cartocdn/, // map tiles: network, not the renderer
  /static\.oracle\.com/, // Redwood's runtime CDN hiccups are network, the renderer reports them itself
  // a third-party resource (map tiles, CDN) the runner cannot reach: network, not the renderer —
  // a failing Mateu request is caught separately (mateu-request-failed)
  /net::ERR_(INTERNET_DISCONNECTED|TIMED_OUT|NAME_NOT_RESOLVED|CONNECTION_TIMED_OUT)/,
];
export const isNoise = (text: string) => CONSOLE_NOISE.some((r) => r.test(text));
