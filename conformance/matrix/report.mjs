#!/usr/bin/env node
/**
 * The matrix's HTML report (conformance/matrix/README.md): one page with
 *   - the coverage grid: gallery page × renderer@backend, each cell = the findings count, linked;
 *   - the visual diff: every screenshot against the BASELINE screenshots (a previous run — CI
 *     downloads the last nightly's), with the diff image, the changed-pixel ratio, side by side;
 *   - the backend contract diff (wire-diff.json), the fuzz verdicts, and every finding.
 * It also writes summary.md (for $GITHUB_STEP_SUMMARY / the nightly issue) and summary.json.
 *
 *   node conformance/matrix/report.mjs [--threshold 0.002]
 *   reads e2e/matrix-results, results/wire-diff.json and (if present) visual-baseline/<renderer>/<backend>/
 *   <route>__<view>.png; writes report/
 * Runs from the e2e/ directory's node_modules (pngjs, pixelmatch).
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const require = createRequire(join(repo, 'e2e', 'package.json'));
const { PNG } = require('pngjs');
const pixelmatch = require('pixelmatch').default ?? require('pixelmatch');

// Fixed locations (no paths on the command line): the runs write e2e/matrix-results, wire-diff.mjs
// writes results/wire-diff.json, CI drops the last nightly's screenshots in visual-baseline/.
const { values: opts } = parseArgs({ options: { threshold: { type: 'string', default: '0.002' } } });
const visualBaseline = join(here, 'visual-baseline');
const values = {
  results: join(repo, 'e2e', 'matrix-results'),
  wire: join(here, 'results', 'wire-diff.json'),
  'baseline-shots': existsSync(visualBaseline) ? visualBaseline : undefined,
  out: join(here, 'report'),
  threshold: opts.threshold,
};
const threshold = Number(values.threshold);
const out = values.out;
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'shots'), { recursive: true });
mkdirSync(join(out, 'diff'), { recursive: true });

const readJson = (f, fb) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : fb);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ── pages ────────────────────────────────────────────────────────────────────────────────────
const pagesDir = join(values.results, 'pages');
const targets = existsSync(pagesDir) ? readdirSync(pagesDir).sort() : [];
const pages = {}; // route → target → result
for (const t of targets) {
  for (const f of readdirSync(join(pagesDir, t))) {
    const r = readJson(join(pagesDir, t, f), null);
    if (!r) continue;
    (pages[r.route] ??= { title: r.title, group: r.group, by: {} }).by[t] = r;
  }
}
const routes = Object.keys(pages).sort((a, b) => (pages[a].group + pages[a].title).localeCompare(pages[b].group + pages[b].title));

// ── visual diff ──────────────────────────────────────────────────────────────────────────────
const shotsDir = join(values.results, 'shots');
const visual = []; // {renderer, backend, route, view, ratio, status}
function readPng(f) { return PNG.sync.read(readFileSync(f)); }
function diffPng(a, b, file) {
  const w = Math.max(a.width, b.width);
  const h = Math.max(a.height, b.height);
  const pad = (img) => {
    if (img.width === w && img.height === h) return img;
    const p = new PNG({ width: w, height: h });
    p.data.fill(255);
    PNG.bitblt(img, p, 0, 0, img.width, img.height, 0, 0);
    return p;
  };
  const pa = pad(a);
  const pb = pad(b);
  const d = new PNG({ width: w, height: h });
  const changed = pixelmatch(pa.data, pb.data, d.data, w, h, { threshold: 0.1, includeAA: false });
  writeFileSync(file, PNG.sync.write(d));
  return { ratio: changed / (w * h), sizeChanged: a.width !== b.width || a.height !== b.height };
}
if (existsSync(shotsDir)) {
  for (const renderer of readdirSync(shotsDir)) {
    for (const backend of readdirSync(join(shotsDir, renderer))) {
      for (const f of readdirSync(join(shotsDir, renderer, backend))) {
        const [route, view] = f.replace(/\.png$/, '').split('__');
        const rel = `${renderer}/${backend}/${f}`;
        mkdirSync(join(out, 'shots', renderer, backend), { recursive: true });
        cpSync(join(shotsDir, rel), join(out, 'shots', rel));
        const entry = { renderer, backend, route, view, shot: `shots/${rel}`, status: 'no-baseline', ratio: null };
        const base = values['baseline-shots'] && join(values['baseline-shots'], rel);
        if (base && existsSync(base)) {
          mkdirSync(join(out, 'baseline', renderer, backend), { recursive: true });
          cpSync(base, join(out, 'baseline', rel));
          entry.baseline = `baseline/${rel}`;
          mkdirSync(join(out, 'diff', renderer, backend), { recursive: true });
          const r = diffPng(readPng(base), readPng(join(shotsDir, rel)), join(out, 'diff', rel));
          entry.diff = `diff/${rel}`;
          entry.ratio = r.ratio;
          entry.status = r.ratio > threshold || r.sizeChanged ? 'changed' : 'same';
        }
        visual.push(entry);
      }
    }
  }
}

// ── wire + fuzz ──────────────────────────────────────────────────────────────────────────────
const wire = readJson(values.wire, null);
const fuzzDir = join(values.results, 'fuzz');
const fuzz = [];
if (existsSync(fuzzDir)) for (const r of readdirSync(fuzzDir)) for (const f of readdirSync(join(fuzzDir, r)).filter((x) => x.endsWith('.json'))) fuzz.push(readJson(join(fuzzDir, r, f)));
const fuzzBad = (v) => v.xss || v.pageErrors?.length || (v.kind === 'valid' ? !v.markerDrawn : !(v.markerDrawn || v.readableError));

// ── summary ──────────────────────────────────────────────────────────────────────────────────
const findingsOf = (r) => Object.entries(r.seen ?? {});
const totals = {
  pages: routes.length,
  targets: targets.length,
  findings: routes.reduce((n, rt) => n + Object.values(pages[rt].by).reduce((m, r) => m + findingsOf(r).length, 0), 0),
  visualChanged: visual.filter((v) => v.status === 'changed').length,
  visualCompared: visual.filter((v) => v.status !== 'no-baseline').length,
  wireDiffs: wire ? wire.results.filter((r) => r.verdict !== 'same').length : null,
  wireUnknown: wire ? wire.results.filter((r) => r.verdict !== 'same' && !r.known).length : null,
  fuzzCases: fuzz.length,
  fuzzFailures: fuzz.filter(fuzzBad).length,
};
const byCheck = {};
for (const rt of routes) for (const r of Object.values(pages[rt].by)) for (const [k] of findingsOf(r)) {
  const [, , check, rule] = k.split('|');
  byCheck[`${check}/${rule}`] = (byCheck[`${check}/${rule}`] ?? 0) + 1;
}
writeFileSync(join(out, 'summary.json'), JSON.stringify({ totals, byCheck }, null, 1));
const md = [
  `### Conformance matrix`,
  ``,
  `${totals.pages} gallery pages × ${totals.targets} renderer@backend targets: **${totals.findings} findings**` +
    (wire ? ` · contract diff: **${totals.wireDiffs}** differences (${totals.wireUnknown} not yet known)` : '') +
    ` · fuzz: **${totals.fuzzFailures}/${totals.fuzzCases}** cases failing` +
    ` · visual: **${totals.visualChanged}** of ${totals.visualCompared} screenshots changed${totals.visualCompared ? '' : ' (no baseline)'}`,
  ``,
  `| Check / rule | Findings |`, `|---|---|`,
  ...Object.entries(byCheck).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => `| ${k} | ${n} |`),
  ``,
  ...(visual.some((v) => v.status === 'changed') ? [
    `**Visual changes** (changed-pixel ratio > ${threshold}):`, ``,
    ...visual.filter((v) => v.status === 'changed').sort((a, b) => b.ratio - a.ratio).slice(0, 30)
      .map((v) => `- ${v.renderer}@${v.backend} \`${v.route}\` ${v.view}: ${(v.ratio * 100).toFixed(2)} %`), ``,
  ] : []),
  `Full report: the \`conformance-matrix-report\` artifact (index.html).`,
].join('\n');
writeFileSync(join(out, 'summary.md'), md + '\n');

// ── HTML ─────────────────────────────────────────────────────────────────────────────────────
const cell = (r) => {
  if (!r) return '<td class="na">—</td>';
  const n = findingsOf(r).length;
  return `<td class="${n ? 'bad' : 'ok'}"><a href="#${esc(r.route)}--${esc(r.renderer)}-${esc(r.backend)}">${n || '✓'}</a></td>`;
};
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Mateu conformance matrix</title>
<style>
body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#1b1f24}h1{font-size:22px}h2{margin-top:36px;border-bottom:1px solid #ddd}
table{border-collapse:collapse;margin:8px 0}td,th{border:1px solid #ddd;padding:3px 7px;text-align:center}th{background:#f6f8fa;position:sticky;top:0}
td.ok{background:#e6f4ea}td.bad{background:#fde7e9}td.na{color:#999}td.l{text-align:left}
.k{font-family:ui-monospace,monospace;font-size:12px}.shots{display:flex;gap:8px;flex-wrap:wrap}.shots figure{margin:0;width:31%}
.shots img{width:100%;border:1px solid #ccc}figcaption{font-size:12px;color:#555}details{margin:6px 0}
.tag{display:inline-block;padding:0 6px;border-radius:8px;background:#eee;font-size:12px}.changed{background:#fde7e9}.same{background:#e6f4ea}
</style></head><body>
<h1>Mateu conformance matrix</h1>
<p>${md.split('\n')[2].replace(/\*\*/g, '')}</p>
<h2>Coverage: gallery page × renderer@backend (findings)</h2>
<table><tr><th>Group</th><th>Page</th>${targets.map((t) => `<th>${esc(t)}</th>`).join('')}</tr>
${routes.map((rt) => `<tr><td class="l">${esc(pages[rt].group)}</td><td class="l">${esc(pages[rt].title)}</td>${targets.map((t) => cell(pages[rt].by[t])).join('')}</tr>`).join('\n')}
</table>
<h2>Findings by check</h2><table><tr><th>Check / rule</th><th>Count</th></tr>
${Object.entries(byCheck).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<tr><td class="l k">${esc(k)}</td><td>${n}</td></tr>`).join('')}</table>
${wire ? `<h2>Backend contract diff (reference ${esc(wire.reference)})</h2><table><tr><th>Page</th><th>Load</th><th>Backend</th><th>Verdict</th><th class="l">First differences</th></tr>
${wire.results.filter((r) => r.verdict !== 'same').map((r) => `<tr><td>${esc(r.route)}</td><td>${esc(r.step)}</td><td>${esc(r.backend)}</td><td class="${r.known ? '' : 'bad'}">${esc(r.verdict)}${r.known ? ' (known)' : ''}</td><td class="l k">${r.diffs.slice(0, 6).map(esc).join('<br>')}</td></tr>`).join('\n')}</table>` : ''}
<h2>Fuzz (${fuzz.length} cases)</h2><table><tr><th>Renderer</th><th>Seed</th><th>Kind</th><th>Defect / root</th><th>Marker</th><th>Readable error</th><th>XSS</th><th class="l">Uncaught errors</th></tr>
${fuzz.sort((a, b) => a.seed - b.seed).map((v) => `<tr class="${fuzzBad(v) ? 'bad' : ''}"><td>${esc(v.renderer)}</td><td>${v.seed}</td><td>${esc(v.kind)}</td><td>${esc(v.defect ?? v.root)}</td><td>${v.markerDrawn ? '✓' : '✗'}</td><td>${v.readableError ? '✓' : ''}</td><td>${v.xss ? '✗ RAN' : ''}</td><td class="l k ${fuzzBad(v) ? 'bad' : ''}">${(v.pageErrors ?? []).map(esc).join('<br>')}</td></tr>`).join('\n')}</table>
<p class="k">Reproduce: node conformance/matrix/fuzz-gen.mjs --seed &lt;seed&gt; [--invalid]</p>
<h2>Pages</h2>
${routes.map((rt) => Object.values(pages[rt].by).map((r) => {
  const shots = visual.filter((v) => v.route === rt && v.renderer === r.renderer && v.backend === r.backend);
  const f = findingsOf(r);
  return `<details id="${esc(rt)}--${esc(r.renderer)}-${esc(r.backend)}" ${f.length ? 'open' : ''}><summary><b>${esc(pages[rt].title)}</b> — ${esc(r.renderer)}@${esc(r.backend)} — ${f.length} findings</summary>
${(r.manualTasks ?? []).length ? `<p class="k">Manual tasks (described in the page's <code># matrix-task</code> comments): ${r.manualTasks.map(esc).join(', ')}</p>` : ''}
<table>${f.map(([k, s]) => `<tr><td class="l k">${esc(k.split('|').slice(1).join(' · '))}</td><td class="l k">${esc(s)}</td></tr>`).join('')}</table>
<div class="shots">${shots.map((v) => `<figure><a href="${esc(v.shot)}"><img loading="lazy" src="${esc(v.shot)}" alt="${esc(rt)} ${esc(v.view)}"></a><figcaption>${esc(v.view)} <span class="tag ${v.status}">${v.status}${v.ratio != null ? ' ' + (v.ratio * 100).toFixed(2) + '%' : ''}</span>${v.diff ? ` · <a href="${esc(v.baseline)}">baseline</a> · <a href="${esc(v.diff)}">diff</a>` : ''}</figcaption></figure>`).join('')}</div></details>`;
}).join('\n')).join('\n')}
</body></html>`;
writeFileSync(join(out, 'index.html'), html);
console.log(md);
console.log(`\nreport: ${relative(process.cwd(), join(out, 'index.html'))}`);
