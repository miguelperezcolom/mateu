import { test, expect } from '@playwright/test';
import { axeFindings, domFindings, type Finding } from '../ux/checks';
import { keyboardFindings } from './keyboard';
import { isNoise, motionFindings, textSpacingFindings } from './extra';
import { genericInteractions } from './interactions';
import { TASKS } from './tasks';
import { GALLERY, keyOf, loadBaseline, record, shotPath, subjectTypeOf, targetOf, UNSTABLE, views, writing } from './matrix';

/**
 * The conformance matrix (conformance/matrix/README.md): every gallery page (every documented
 * component in its variants and states, and the page templates) on one renderer × backend, in each
 * view (light/dark × desktop/tablet/phone/320 px). Per page and view: it renders (no failure text,
 * no unsupported placeholder, not blank), nothing cut / overlapping / scrolling sideways, phone
 * targets ≥ 24 px, axe WCAG 2.2 AA, no console error / page error / failed Mateu request, the page's
 * component found by its data-mateu-type (subjectTypeOf); on the
 * desktop view also keyboard-only use, text spacing, reduced motion, the generic interactions and
 * the page's named tasks. A full-page screenshot per view feeds the visual diff.
 *
 * Findings are ratcheted per RENDERER (tests/matrix/baseline/<renderer>.json): a new one fails, a
 * fixed one must be removed, and every backend is held to the same list.
 */
test.describe.configure({ mode: 'parallel' });

// an empty MATRIX_ROUTES (a workflow_dispatch without pages) means every page
const only = process.env.MATRIX_ROUTES ? process.env.MATRIX_ROUTES.split(',').map((r) => r.trim()).filter(Boolean) : undefined;

for (const pageDef of GALLERY.filter((p) => !only || only.includes(p.route))) {
  test(`gallery ${pageDef.route}`, async ({ browser }, testInfo) => {
    const target = targetOf(testInfo);
    const { renderer } = target;
    test.skip(pageDef.skip.includes(renderer.id), `${pageDef.route} does not exist on ${renderer.id} (declared in the page)`);
    testInfo.setTimeout(renderer.id === 'redwood' ? 240000 : 150000);
    const baseURL = testInfo.project.use.baseURL!;
    const baseline = loadBaseline(renderer.id);
    const seen: Record<string, string> = {};
    const covered: string[] = [];
    const perView: Record<string, { findings: Finding[]; shot: string; ms: number }> = {};
    const manual = new Set<string>();

    for (const view of views(renderer)) {
      const context = await browser.newContext({
        viewport: { width: view.width, height: view.height },
        colorScheme: view.theme,
        reducedMotion: view.deep ? 'reduce' : 'no-preference',
        locale: 'en-US',
      });
      await context.addInitScript((t) => { try { localStorage.setItem('mateu-theme', t); } catch { /* refused */ } }, view.theme);
      const page = await context.newPage();
      const problems: Finding[] = [];
      page.on('pageerror', (e) => problems.push({ check: 'console', rule: 'page-error', sample: e.message.slice(0, 140) }));
      page.on('console', (m) => {
        if (m.type() === 'error' && !isNoise(m.text() + ' ' + (m.location()?.url ?? ''))) {
          problems.push({ check: 'console', rule: 'console-error', sample: m.text().slice(0, 140) });
        }
      });
      const reading: Promise<unknown>[] = [];
      page.on('response', (r) => {
        if (r.status() >= 400 && /\/mateu\//.test(r.url()) && !isNoise(r.url())) {
          problems.push({ check: 'console', rule: 'mateu-request-failed', sample: `${r.status()} ${new URL(r.url()).pathname}` });
        }
        // an error the SERVER answers ("Route not found: /x", an exception's toast) is a screen
        // that did not render, whatever the renderer then draws around it
        if (r.ok() && /\/mateu\/v3\/sync\//.test(r.url())) {
          reading.push(r.json().then((body: { messages?: { variant?: string; text?: string }[] }) => {
            for (const m of body?.messages ?? []) {
              if (m.variant === 'error') problems.push({ check: 'renders', rule: 'server-error-message', sample: String(m.text).slice(0, 140) });
            }
          }).catch(() => {}));
        }
      });
      covered.push(`${pageDef.route}|${view.id}|`);
      const started = Date.now();
      const findings: Finding[] = [];
      try {
        await renderer.open(page, `${baseURL}/gallery/${pageDef.route}`);
        const ms = Date.now() - started;
        const dom = await domFindings(page, view.width < 600);
        findings.push(...dom, ...(await axeFindings(page)));
        // the renderer-neutral hook: the page's component carries data-mateu-type (CSS pierces open
        // shadow roots) — what tests and the video recordings find a component by, on every renderer
        const subject = subjectTypeOf(pageDef.route, renderer.id);
        if (subject && (await page.locator(`[data-mateu-type="${subject}"]`).count()) === 0) {
          findings.push({ check: 'hook', rule: 'data-mateu-type-missing', sample: subject });
        }
        const shot = shotPath(target, pageDef.route, view.id);
        await fullShot(page, shot);
        if (view.deep) {
          findings.push(...(await motionFindings(page)));
          findings.push(...(await keyboardFindings(page)));
          findings.push(...(await genericInteractions(page)));
          for (const { id, trigger } of pageDef.tasks) {
            const task = TASKS[id];
            // a task no code implements yet is a manual check, listed in the report
            if (!task) { manual.add(id); continue; }
            await renderer.open(page, `${baseURL}/gallery/${pageDef.route}`);
            findings.push(...(await task(page, trigger).catch((e) => [{ check: 'task', rule: `${id}-failed`, sample: String(e).split('\n')[0].slice(0, 140) }])));
          }
          // last: it changes the page's styles for good
          await renderer.open(page, `${baseURL}/gallery/${pageDef.route}`);
          findings.push(...(await textSpacingFindings(page, false, await domFindings(page, false))));
        }
        perView[view.id] = { findings: [], shot, ms };
      } catch (e) {
        findings.push({ check: 'renders', rule: 'did-not-open', sample: String(e).split('\n')[0].slice(0, 140) });
        perView[view.id] = { findings: [], shot: '', ms: Date.now() - started };
      } finally {
        await Promise.all(reading);
        // one of each kind per view is enough to name the defect
        const kinds = new Set<string>();
        for (const p of problems) if (!kinds.has(p.rule)) { kinds.add(p.rule); findings.push(p); }
        perView[view.id].findings = findings;
        for (const f of findings) seen[keyOf(pageDef.route, view.id, f)] ??= f.sample;
        await context.close();
      }
    }

    record(target, pageDef.route, { route: pageDef.route, title: pageDef.title, group: pageDef.group, renderer: renderer.id, backend: target.backend, views: perView, seen, covered, manualTasks: [...manual] });
    if (writing()) return;
    const unstable = (k: string) => baseline[k]?.startsWith(UNSTABLE) ?? false;
    const known = Object.keys(baseline).filter((k) => covered.some((c) => k.startsWith(c)) && !unstable(k));
    const fresh = Object.keys(seen).filter((k) => !(k in baseline)).map((k) => `${k} — ${seen[k]}`);
    const stale = known.filter((k) => !(k in seen));
    expect(fresh, `new findings on ${renderer.id}@${target.backend} (fix them, or — reviewed — MATRIX_BASELINE_WRITE=true)`).toEqual([]);
    // a fixed finding does not fail the run (fixes land in their own PRs, often before the baseline
    // is refreshed): it is annotated and listed in the report, and `baseline.mjs` drops it
    if (stale.length) testInfo.annotations.push({ type: 'fixed', description: `${stale.length} known finding(s) gone — refresh the baseline: ${stale.slice(0, 5).join('; ')}` });
  });
}

/**
 * A full-page screenshot that also shows content scrolling inside the app shell's own scroller (a
 * `fullPage` screenshot only grows with the document): the viewport is made as tall as the tallest
 * scroll area for the shot, then restored.
 */
async function fullShot(page: import('@playwright/test').Page, path: string) {
  const size = page.viewportSize()!;
  const extra = await page.evaluate(() => {
    let max = 0;
    const visit = (root: Document | ShadowRoot) => {
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const e = el as HTMLElement;
        if (e.scrollHeight > e.clientHeight + 4 && e.clientHeight > 100) {
          const oy = getComputedStyle(e).overflowY;
          if (oy === 'auto' || oy === 'scroll') max = Math.max(max, e.scrollHeight - e.clientHeight);
        }
        if (e.shadowRoot) visit(e.shadowRoot);
      }
    };
    visit(document);
    return max;
  });
  if (extra > 0) await page.setViewportSize({ width: size.width, height: Math.min(size.height + extra, 12000) });
  await page.waitForTimeout(extra > 0 ? 300 : 0);
  await page.screenshot({ path, fullPage: true, animations: 'disabled', caret: 'hide' });
  if (extra > 0) await page.setViewportSize(size);
}
