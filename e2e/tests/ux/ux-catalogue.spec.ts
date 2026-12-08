import { test, expect } from '@playwright/test';
import { CATALOGUE, VIEWS } from './catalogue';
import { axeFindings, domFindings } from './checks';
import { keyOf, loadBaseline, record, UNSTABLE, writing } from './baseline';
import { rendererOf } from './renderers';

/**
 * Layer A of the cross-renderer UX suite (design/renderers/cross-renderer-ux-tests.md): every
 * catalogue screen, in each theme × width, must render, be readable (contrast), not scroll
 * sideways, not cut a control, keep phone targets ≥ 24px and pass axe WCAG 2.2 AA — on EVERY
 * renderer. Findings that exist today are the renderer's baseline (the backlog); a new one fails,
 * and a fixed one must be removed from the baseline.
 */
for (const route of CATALOGUE) {
  test(`ux ${route}`, async ({ browser }, testInfo) => {
    const renderer = rendererOf(testInfo);
    const baseURL = testInfo.project.use.baseURL!;
    const baseline = loadBaseline(renderer.id);
    const seen: Record<string, string> = {};
    const covered: string[] = [];

    for (const view of VIEWS) {
      if (!renderer.themes.includes(view.theme)) continue;
      const context = await browser.newContext({
        viewport: { width: view.width, height: view.width < 600 ? 844 : 900 },
        colorScheme: view.theme,
      });
      await context.addInitScript((t) => { try { localStorage.setItem('mateu-theme', t); } catch { /* storage refused */ } }, view.theme);
      const page = await context.newPage();
      // UX_FAKE_NOW=<ISO date> runs the screens as if the browser's today were another day: a
      // screen whose findings change with it depends on the date (the calendar did, v3.0.20)
      if (process.env.UX_FAKE_NOW) await page.clock.setSystemTime(new Date(process.env.UX_FAKE_NOW));
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
      covered.push(`${route}|${view.theme}|${view.width}|`);
      try {
        await renderer.open(page, baseURL + route);
        const findings = [
          ...(await domFindings(page, view.width < 600)),
          ...(await axeFindings(page)),
          ...errors.slice(0, 1).map((e) => ({ check: 'renders', rule: 'page-error', sample: e })),
        ];
        for (const f of findings) seen[keyOf(route, view.theme, view.width, f)] ??= f.sample;
        if (findings.length) {
          await testInfo.attach(`${view.theme}-${view.width}.png`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
        }
      } finally {
        await context.close();
      }
    }

    // always kept (test-results/ux-findings, uploaded by CI): a baseline can be rebuilt from a CI run
    // — where fonts and metrics are the runners' — with `node ux-baseline.mjs <findings dir>`
    record(renderer.id, route, seen, covered);
    if (writing()) return;
    // a finding whose sample starts with "unstable:" comes and goes with timing (a gantt bar at the
    // scroll edge…): tolerated either way, and the baseline file says so
    const unstable = (k: string) => baseline[k]?.startsWith(UNSTABLE) ?? false;
    const known = Object.keys(baseline).filter((k) => covered.some((c) => k.startsWith(c)) && !unstable(k));
    const fresh = Object.keys(seen).filter((k) => !(k in baseline)).map((k) => `${k} — ${seen[k]}`);
    const stale = known.filter((k) => !(k in seen));
    expect(fresh, `new UX findings on ${renderer.id} (fix them, or — reviewed — UX_BASELINE_WRITE=true)`).toEqual([]);
    expect(stale, `fixed on ${renderer.id}: remove from e2e/tests/ux/baseline/${renderer.id}.json`).toEqual([]);
  });
}
