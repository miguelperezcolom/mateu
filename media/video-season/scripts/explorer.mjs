// Helpers shared by the season's live.mjs files: the Mateu Explorer (demo/demo-explorer) filmed with the
// Shot API of record-live.mjs. Nothing here draws anything: it scrolls the real page and waits for it.

/**
 * A component by its WIRE TYPE, as a CSS selector: `[data-mateu-type="Stat"]`, the renderer-neutral hook
 * every renderer stamps on a component's root (Mateu 3.4: Lumo, Aura, Redwood, Primer, UI5, SLDS), or —
 * on Lumo/Aura before 3.4 — the Lit/Vaadin tag it is drawn as (`legacy`, e.g. 'mateu-stat'). So one
 * script films every renderer from 3.4 on and still films Lumo on 3.3.x.
 *   page.locator(mt('Stat', 'mateu-stat')).nth(1)
 */
export const mt = (type, legacy) => (legacy
  // the legacy tag only where nothing is stamped: not a stamped element, not inside one (a 3.4 renderer
  // stamps a wrapper around the Vaadin element, which must not count twice in nth())
  ? `[data-mateu-type="${type}"], ${legacy}:not([data-mateu-type]):not([data-mateu-type] ${legacy})`
  : `[data-mateu-type="${type}"]`);

/**
 * A text on the page, renderer-neutral: locator(word('Included')). The `mtword` selector engine (registered by
 * record-live.mjs) takes the visible elements whose own text IS the text (exact), and only when there are none
 * the ones where it appears as a whole word: renderers compose a label with more ("Added · € 20 / person") and
 * UI5's web components add text of their own, so an exact match alone fails there. A fallback to the whole
 * word, or more than one visible match, is logged as a lookup warning (build/<key>/<lang>/lookups.txt), so a
 * reviewer checks those frames only.
 */
export const word = (text) => `mtword=${JSON.stringify(String(text))}`;

/** Whether the renderer stamps data-mateu-type (3.4+): where a legacy tag also matches the shell's own
 * elements (its icons, its menu bar), an nth() over the legacy tag counts those first. */
export const stampedPage = async (page) => (await page.locator('[data-mateu-type]').count()) > 0;

/** The viewport every season video films (16:9, fits the series' console window; scale 2 for the camera). */
export const VIEW = { viewport: { w: 1600, h: 900 }, scale: 2 };

/** The Explorer route of an entry, and a ready test for c.open(). */
export const entry = (route) => route;

/** Wait (filming) until cond() is true. */
export async function waitOn(s, cond, what, max = 300) {
  for (let i = 0; i < max; i++) { if (await cond()) return; await s.settleFrames(1); }
  throw new Error(`${s.scene.id}: never saw ${what}`);
}
// any VISIBLE match: a renderer may keep hidden copies of the same text (Primer keeps every code tab in the DOM)
export const visible = (loc) => () => loc.filter({ visible: true }).first().isVisible().catch(() => false);

/** The page's main scroller (the Explorer scrolls a container, not the window). */
const SCROLLER = () => {
  const all = [];
  const walk = (r) => { for (const e of r.querySelectorAll('*')) { if (e.scrollHeight > e.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(e).overflowY)) all.push(e); if (e.shadowRoot) walk(e.shadowRoot); } };
  walk(document);
  return all.sort((a, b) => b.clientHeight - a.clientHeight)[0] || document.scrollingElement;
};

/** Where the scroller would have to be for `loc` to sit `top` px below the viewport top. */
async function targetScroll(page, loc, top) {
  const b = await loc.first().boundingBox();
  if (!b) throw new Error(`scroll target not visible: ${loc}`);
  return page.evaluate(([el, dy]) => Math.max(0, Math.min(el.scrollHeight - el.clientHeight, el.scrollTop + dy)), [await page.evaluateHandle(SCROLLER), b.y - top]);
}
const setScroll = async (page, y) => page.evaluate(([el, v]) => { el.scrollTop = v; }, [await page.evaluateHandle(SCROLLER), y]);
const getScroll = async (page) => page.evaluate((el) => el.scrollTop, await page.evaluateHandle(SCROLLER));

/** Off camera: put `loc` `top` px below the top of the viewport. */
export async function scrollNow(page, loc, top = 120) { await setScroll(page, await targetScroll(page, loc, top)); }

/** On camera: scroll the real page, eased, so `loc` ends `top` px below the viewport top. */
export async function scrollTo(s, page, loc, { top = 120, dur = 1.2 } = {}) {
  const from = await getScroll(page), to = await targetScroll(page, loc, top);
  const n = Math.max(1, Math.round(dur * 30));
  const eio = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  for (let i = 1; i <= n; i++) { await setScroll(page, from + (to - from) * eio(i / n)); await s.frame(); }
}

/** The host shown in the console window's title bar. */
export function setOrigin(c, scene, url) {
  return import('node:fs').then(({ readFileSync, writeFileSync, existsSync }) => {
    const f = `${c.build}/live/${scene}/index.json`;
    if (!existsSync(f)) return;
    const ix = JSON.parse(readFileSync(f, 'utf8')); const u = new URL(url); ix.origin = u.host + u.pathname; writeFileSync(f, JSON.stringify(ix));
  });
}
