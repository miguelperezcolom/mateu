#!/usr/bin/env node
/**
 * Writes the matrix ratchet from a run's results (conformance/matrix/README.md): page findings into
 * e2e/tests/matrix/baseline/<renderer>.json (the views a run covered are replaced, the rest kept;
 * an entry whose sample starts with "unstable: " is kept as it is) and failing fuzz seeds into
 * baseline/fuzz-<renderer>.json. The baselines are those of the Linux CI runners: run it over a
 * downloaded nightly artifact — `node conformance/matrix/baseline.mjs <artifact>/matrix-results`.
 *
 *   node conformance/matrix/baseline.mjs [e2e/matrix-results]
 */
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const results = process.argv[2] ?? join(here, '..', '..', 'e2e', 'matrix-results');
const dir = join(here, '..', '..', 'e2e', 'tests', 'matrix', 'baseline');
mkdirSync(dir, { recursive: true });
const readJson = (f, fb) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : fb);
const write = (file, obj) => writeFileSync(file, JSON.stringify(Object.fromEntries(Object.keys(obj).sort((a, b) => a.localeCompare(b, 'en')).map((k) => [k, obj[k]])), null, 1) + '\n');
const UNSTABLE = 'unstable: ';

const byRenderer = {};
const pagesDir = join(results, 'pages');
for (const target of existsSync(pagesDir) ? readdirSync(pagesDir) : []) {
  const renderer = target.split('@')[0];
  for (const f of readdirSync(join(pagesDir, target))) (byRenderer[renderer] ??= []).push(readJson(join(pagesDir, target, f)));
}
for (const [renderer, runs] of Object.entries(byRenderer)) {
  const file = join(dir, `${renderer}.json`);
  const base = readJson(file, {});
  for (const { covered } of runs) for (const k of Object.keys(base)) if (covered.some((c) => k.startsWith(c)) && !base[k].startsWith(UNSTABLE)) delete base[k];
  for (const { seen } of runs) for (const [k, s] of Object.entries(seen)) if (!base[k]?.startsWith(UNSTABLE)) base[k] = s;
  write(file, base);
  console.log(`${renderer}: ${Object.keys(base).length} known findings`);
}

const fuzzDir = join(results, 'fuzz');
for (const renderer of existsSync(fuzzDir) ? readdirSync(fuzzDir) : []) {
  const file = join(dir, `fuzz-${renderer}.json`);
  const base = readJson(file, {});
  for (const f of readdirSync(join(fuzzDir, renderer)).filter((x) => x.endsWith('.json'))) {
    const v = readJson(join(fuzzDir, renderer, f));
    const bad = v.xss || v.pageErrors?.length || (v.kind === 'valid' ? !v.markerDrawn : !(v.markerDrawn || v.readableError));
    if (bad) base[String(v.seed)] = `${v.kind} ${v.defect ?? v.root}: ${v.xss ? 'payload ran; ' : ''}${v.pageErrors?.[0] ?? (v.markerDrawn ? '' : 'screen blank')}`.slice(0, 200);
    else delete base[String(v.seed)];
  }
  write(file, base);
  console.log(`fuzz ${renderer}: ${Object.keys(base).length} known failing seeds`);
}
