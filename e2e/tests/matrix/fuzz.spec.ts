import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';
import { loadBaseline, resultsDir, targetOf, writing } from './matrix';

/**
 * Wire fuzzing (conformance/matrix/README.md, generator conformance/matrix/fuzz-gen.mjs): the
 * renderer's first Mateu answer is replaced by a generated component tree — valid, or with one
 * deliberate defect. Whatever the tree, the renderer must not throw an uncaught error, must not run
 * an HTML/script payload, and must keep the screen usable: the marker text next to the generated
 * subtree is drawn (a defect stays inside its component) or a readable error is shown.
 *
 * MATRIX_FUZZ=<cases> (default 16; 0 = off), MATRIX_FUZZ_SEED=<first seed> (default 1000). Runs
 * on the first backend listed for each renderer only: the backend is bypassed anyway.
 * Reproduce one case: `node conformance/matrix/fuzz-gen.mjs --seed <seed> [--invalid]`.
 */
const COUNT = Number(process.env.MATRIX_FUZZ ?? 16);
const SEED = Number(process.env.MATRIX_FUZZ_SEED ?? 1000);
const repo = path.resolve(__dirname, '..', '..', '..');
const CASES: { seed: number; kind: string; defect: string | null; root: string | null; tree: unknown }[] = COUNT > 0
  ? JSON.parse(execFileSync(process.execPath, [path.join(repo, 'conformance', 'matrix', 'fuzz-gen.mjs'), '--count', String(COUNT), '--seed', String(SEED)], { encoding: 'utf8', maxBuffer: 64 << 20 }))
  : [];

/** The first backend listed in MATRIX for a renderer: the one its fuzz runs on. */
const firstBackend = (renderer: string) => (process.env.MATRIX ?? '').split(',').map((e) => e.split('=')[0]).find((t) => t.startsWith(renderer + '@'))?.split('@')[1];

/** Texts a renderer shows when it refuses or fails to draw something: a readable error. */
const ERROR_TEXT = /error|could not|cannot|unsupported|not supported|something went wrong|invalid|failed/i;

test.describe.configure({ mode: 'parallel' });

for (const c of CASES) {
  test(`fuzz ${c.kind} seed ${c.seed} (${c.defect ?? c.root})`, async ({ page }, testInfo) => {
    const target = targetOf(testInfo);
    test.skip(firstBackend(target.renderer.id) !== target.backend, 'fuzz runs on the first backend of each renderer');
    // known failures (baseline/fuzz-<renderer>.json): expected to fail — one that passes fails the
    // run, so a fix is recorded by removing its entry
    const known = loadBaseline(`fuzz-${target.renderer.id}`)[String(c.seed)];

    testInfo.setTimeout(90000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
    let served = false;
    // the CONTENT load is replaced (the shell load, consumedRoute "_empty", goes through): every
    // renderer draws content where the page goes, while some ignore a shell answer that is no App
    await page.route('**/mateu/v3/sync/**', async (route) => {
      let body: { initiatorComponentId?: string; consumedRoute?: string; actionId?: string } = {};
      try { body = JSON.parse(route.request().postData() ?? '{}'); } catch { /* none */ }
      // shell loads: consumedRoute "_empty" (Vaadin, React renderers), actionId "__load__" (Redwood)
      const shell = body.consumedRoute === '_empty' || body.actionId === '__load__' || /\/_no_route$/.test(new URL(route.request().url()).pathname);
      if (served || shell) return route.continue();
      served = true;
      const initiator = body.initiatorComponentId ?? null;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ commands: [], messages: [], fragments: [{ targetComponentId: initiator, component: c.tree }] }),
      });
    });
    await target.renderer.open(page, `${testInfo.project.use.baseURL}/gallery/overview`).catch(() => {});
    await page.waitForTimeout(1500);

    const state = await page.evaluate((marker) => {
      let text = '';
      const walk = (root: Document | ShadowRoot) => {
        const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n = tw.nextNode(); n; n = tw.nextNode()) text += ' ' + n.nodeValue;
        for (const el of Array.from(root.querySelectorAll('*'))) if ((el as HTMLElement).shadowRoot) walk((el as HTMLElement).shadowRoot!);
      };
      walk(document);
      return { xss: (window as unknown as { __mateuXss?: number }).__mateuXss === 1, marker: text.includes(marker), text: text.replace(/\s+/g, ' ').trim().slice(0, 4000) };
    }, `fuzz-marker-${c.seed}`);

    const verdict = {
      ...c, tree: undefined, renderer: target.renderer.id,
      pageErrors: errors, xss: state.xss, markerDrawn: state.marker,
      readableError: ERROR_TEXT.test(state.text),
    };
    const dir = path.join(resultsDir, 'fuzz', target.renderer.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `seed-${c.seed}.json`), JSON.stringify(verdict, null, 1));
    if (!state.marker) await page.screenshot({ path: path.join(dir, `seed-${c.seed}.png`), fullPage: true }).catch(() => {});

    if (writing()) return;
    const ok = !state.xss && errors.length === 0 && (state.marker || (c.kind === 'invalid' && verdict.readableError));
    if (known) {
      // known failure: expected; if it now passes, it is annotated (baseline.mjs drops it), not failed
      if (ok) testInfo.annotations.push({ type: 'fixed', description: `known fuzz failure gone: ${known}` });
      return;
    }
    const repro = `node conformance/matrix/fuzz-gen.mjs --seed ${c.seed}${c.kind === 'invalid' ? ' --invalid' : ''}`;
    expect(state.xss, `the HTML payload RAN (${repro})`).toBe(false);
    expect(errors, `uncaught errors (${repro})`).toEqual([]);
    if (c.kind === 'valid') expect(state.marker, `a valid tree blanked the screen (${repro})`).toBe(true);
    else expect(state.marker || verdict.readableError, `an invalid tree left no marker and no readable error (${repro})`).toBe(true);
  });
}
