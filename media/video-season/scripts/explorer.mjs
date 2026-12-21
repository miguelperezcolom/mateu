// Helpers shared by the season's live.mjs files: the Mateu Explorer (demo/demo-explorer) filmed with the
// Shot API of record-live.mjs. Nothing here draws anything: it scrolls the real page and waits for it.

/** The viewport every season video films (16:9, fits the series' console window; scale 2 for the camera). */
export const VIEW = { viewport: { w: 1600, h: 900 }, scale: 2 };

/** The Explorer route of an entry, and a ready test for c.open(). */
export const entry = (route) => route;

/** Wait (filming) until cond() is true. */
export async function waitOn(s, cond, what, max = 300) {
  for (let i = 0; i < max; i++) { if (await cond()) return; await s.settleFrames(1); }
  throw new Error(`${s.scene.id}: never saw ${what}`);
}
export const visible = (loc) => () => loc.first().isVisible().catch(() => false);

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
  return page.evaluate(([S, dy]) => { const s = eval(`(${S})`)(); return Math.max(0, Math.min(s.scrollHeight - s.clientHeight, s.scrollTop + dy)); }, [SCROLLER.toString(), b.y - top]);
}
const setScroll = (page, y) => page.evaluate(([S, v]) => { eval(`(${S})`)().scrollTop = v; }, [SCROLLER.toString(), y]);
const getScroll = (page) => page.evaluate((S) => eval(`(${S})`)().scrollTop, SCROLLER.toString());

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
