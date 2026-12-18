#!/usr/bin/env node
/**
 * Backend contract diff (conformance/matrix/README.md): every gallery page loaded from every backend
 * exactly as a renderer loads it — the page's `<mateu-ui baseUrl pathPrefix>` decides the sync
 * endpoint and the route — normalised with the corpus rules (conformance/README.md "Normalisation")
 * and compared with the REFERENCE backend's answer. A difference is a contract break of one backend
 * (or of the reference), reported with the JSON paths that differ.
 *
 *   node conformance/matrix/wire-diff.mjs --backend mvc=http://localhost:8080 \
 *        --backend python=http://localhost:18831 [--reference mvc] [--out conformance/matrix/results]
 *        [--routes badge,button] [--known conformance/matrix/known-wire-diffs.json]
 *
 * Exit code 1 when a page differs and the difference is not listed in the known-differences file
 * (a ratchet like the UX baselines: a listed difference that disappeared must be removed too).
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { safePath } from './safe-path.mjs';
import { galleryPages } from './gallery.mjs';
import { normalise } from './normalise.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({
  options: {
    backend: { type: 'string', multiple: true },
    reference: { type: 'string' },
    out: { type: 'string', default: join(here, 'results') },
    routes: { type: 'string' },
    known: { type: 'string', default: join(here, 'known-wire-diffs.json') },
    'write-known': { type: 'boolean', default: false },
  },
});

const backends = (values.backend ?? []).map((b) => {
  const [name, url] = b.split('=');
  return { name, url: url.replace(/\/$/, '') };
});
if (backends.length < 2) {
  console.error('wire-diff: give at least two --backend name=url');
  process.exit(2);
}
const reference = values.reference ?? backends[0].name;
for (const k of ['out', 'known']) values[k] = safePath(values[k], `--${k}`);
const wanted = values.routes?.split(',');
const pages = galleryPages().filter((p) => !wanted || wanted.includes(p.route));

/** What a renderer reads from the served page: the sync base url and the path prefix it strips. */
async function pageContract(base, path) {
  const res = await fetch(base + path, { headers: { Accept: 'text/html' } });
  const html = await res.text();
  const tag = /<mateu-ui\b[^>]*\bbaseUrl="([^"]*)"[^>]*>/i.exec(html);
  const prefix = /<mateu-ui\b[^>]*\bpathPrefix="([^"]*)"[^>]*>/i.exec(html);
  return { status: res.status, baseUrl: tag?.[1] ?? '', pathPrefix: prefix?.[1] ?? '' };
}

/**
 * Both loads a renderer makes for a deep link: the SHELL load (consumedRoute `_empty`: the app shell
 * around the page, if any) and the CONTENT load (the page itself).
 */
async function load(backend, page, step) {
  const path = `/gallery/${page.route}`;
  const contract = await pageContract(backend.url, path);
  let route = path;
  if (contract.pathPrefix && route.startsWith(contract.pathPrefix)) route = route.slice(contract.pathPrefix.length);
  route = route.replace(/^\//, '');
  const url = `${backend.url}${contract.baseUrl}/mateu/v3/sync/${route || '_no_route'}`;
  const body = step === 'shell'
    ? { route: '/' + route, consumedRoute: '_empty', actionId: '', appState: {}, initiatorComponentId: '_ux' }
    : { route: '/' + route, consumedRoute: '', actionId: '', componentState: {}, initiatorComponentId: null };
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* reported below */ }
  return { page: contract.status, status: res.status, url, json, raw: json ? null : text.slice(0, 300) };
}

/** The JSON paths where a and b differ (at most `max`). */
function diffPaths(a, b, path = '$', out = [], max = 40) {
  if (out.length >= max) return out;
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  const obj = (v) => v && typeof v === 'object';
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${path}: ${a.length} items vs ${b.length}`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) diffPaths(a[i], b[i], `${path}[${i}]`, out, max);
    return out;
  }
  if (obj(a) && obj(b) && !Array.isArray(a) && !Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(k in a)) out.push(`${path}.${k}: missing in reference, ${short(b[k])} here`);
      else if (!(k in b)) out.push(`${path}.${k}: ${short(a[k])} in reference, missing here`);
      else diffPaths(a[k], b[k], `${path}.${k}`, out, max);
      if (out.length >= max) break;
    }
    return out;
  }
  out.push(`${path}: ${short(a)} vs ${short(b)}`);
  return out;
}
const short = (v) => { const s = JSON.stringify(v) ?? 'undefined'; return s.length > 80 ? s.slice(0, 77) + '…' : s; };

/** The type path of a node: what a reader of the diff needs to find it ("Form > HorizontalLayout > Badge"). */
function describePath(tree, path) {
  const types = [];
  let node = { $: tree };
  for (const part of path.replace(/^\$/, '$').match(/\$|\.[^.[]+|\[\d+\]/g) ?? []) {
    const key = part === '$' ? '$' : part.startsWith('[') ? Number(part.slice(1, -1)) : part.slice(1);
    node = node?.[key];
    const t = node?.metadata?.type ?? node?.type;
    if (t && t !== 'ClientSide' && types[types.length - 1] !== t) types.push(t);
  }
  return types.join(' > ');
}

/**
 * What legitimately differs between a backend that MOUNTS the gallery (Java: its own base url
 * /gallery, routes relative to it) and one that serves it from the root with prefixed routes (the
 * ports): the mount prefix in routes, and the routing members that carry it. Also the app's
 * classpath-wide catalogues (Java's sample1 serves the gallery next to other specs). Everything
 * else must match.
 */
const MOUNT_KEYS = new Set(['consumedRoute', 'uriPrefix', 'homeBaseUrl', 'homeUriPrefix', 'baseUrl', 'actionCatalogue', 'components', 'restSources', 'requiredCapabilities']);
function mountRelative(node) {
  if (Array.isArray(node)) return node.map(mountRelative);
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) if (!MOUNT_KEYS.has(k)) out[k] = mountRelative(v);
    return out;
  }
  if (typeof node === 'string') return node.replace(/^\/gallery(?=\/|$)/, '').replace(/^gallery\//, '');
  return node;
}
const canon = (json) => normalise(mountRelative(json));

const known = existsSync(values.known) ? JSON.parse(readFileSync(values.known, 'utf8')) : {};
const results = [];
for (const page of pages) for (const step of ['content', 'shell']) {
  const loaded = {};
  for (const b of backends) {
    try { loaded[b.name] = await load(b, page, step); } catch (e) { loaded[b.name] = { error: String(e) }; }
  }
  const ref = loaded[reference];
  const refNorm = ref?.json ? canon(ref.json) : null;
  for (const b of backends) {
    if (b.name === reference) continue;
    const got = loaded[b.name];
    const key = `${page.route}|${step}|${b.name}`;
    let verdict = 'same';
    let diffs = [];
    if (got.error || !got.json) { verdict = 'error'; diffs = [got.error ?? `HTTP ${got.status}: ${got.raw}`]; }
    else if (!refNorm) { verdict = 'error'; diffs = [`reference ${reference} failed: ${ref?.error ?? ref?.raw}`]; }
    else {
      const norm = canon(got.json);
      diffs = diffPaths(refNorm, norm).map((d) => {
        const where = describePath(refNorm, d.split(':')[0]);
        return where ? `${d}   [${where}]` : d;
      });
      if (diffs.length) verdict = 'differs';
    }
    const isKnown = verdict !== 'same' && key in known;
    results.push({ route: page.route, step, backend: b.name, reference, verdict, known: isKnown, knownReason: known[key], diffs, url: got.url });
  }
}

const fresh = results.filter((r) => r.verdict !== 'same' && !r.known);
const stale = Object.keys(known).filter((k) => {
  const [route, step, backend] = k.split('|');
  if (!pages.some((p) => p.route === route) || !backends.some((b) => b.name === backend)) return false;
  return results.some((r) => r.route === route && r.step === step && r.backend === backend && r.verdict === 'same');
});

mkdirSync(values.out, { recursive: true });
writeFileSync(join(values.out, 'wire-diff.json'), JSON.stringify({ reference, backends, results, stale }, null, 1));
if (values['write-known']) {
  const next = { ...known };
  for (const r of fresh) next[`${r.route}|${r.step}|${r.backend}`] = 'TODO: why (reviewed) — ' + r.diffs[0];
  for (const k of stale) delete next[k];
  writeFileSync(values.known, JSON.stringify(Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b))), null, 1) + '\n');
}

const by = (v) => results.filter((r) => r.verdict === v).length;
console.log(`wire-diff vs ${reference}: ${pages.length} pages × 2 loads × ${backends.length - 1} backends — same ${by('same')}, differs ${by('differs')}, error ${by('error')} (known ${results.filter((r) => r.known).length})`);
for (const r of fresh) {
  console.log(`\n✗ ${r.route} (${r.step}) on ${r.backend}: ${r.verdict}`);
  for (const d of r.diffs.slice(0, 12)) console.log(`    ${d}`);
}
for (const k of stale) console.log(`\n✓ fixed: ${k} — remove it from ${values.known}`);
process.exit(fresh.length || stale.length ? 1 : 0);
