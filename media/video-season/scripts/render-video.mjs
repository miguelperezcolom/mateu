// Renders a chapter master frame by frame (the promo's render-animated.mjs, generalised): the player
// page (scenes/player.html) exposes render(t); for every frame this sets t, waits for any recorded
// console frame to decode, screenshots 1920x1080 and pipes the PNG to ffmpeg. Deterministic.
//
//   node scripts/render-video.mjs <NN> <lang>                    # → build/chNN/<lang>/video.mp4 (silent)
//   node scripts/render-video.mjs <NN> <lang> --stills 3,12.5    # single frames → build/chNN/<lang>/stills/
//   node scripts/render-video.mjs <NN> <lang> --from 38 --to 55  # a range
//   node scripts/render-video.mjs <NN> <lang> --thumb            # the thumbnail still → build/chNN/thumb.png
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync, existsSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(here, '../..');   // the mateu repository (media/video-season lives in it)
const [chapter, lang] = process.argv.slice(2);
// The build key: <family>-<slug>-<renderer> (render.sh exports KEY), so one script renders once per renderer.
const key = process.env.KEY || `${chapter.replace(/\//g, "-")}-${process.env.RENDERER || "lumo"}`;
const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
const flag = (name) => process.argv.includes(`--${name}`);
const FPS = 30;
const chDir = resolve(here, `chapters/${chapter}`);
const build = resolve(here, `build/${key}/${lang}`);
const read = (p) => readFileSync(p, 'utf8');
const json = (p) => JSON.parse(read(p));

// One script per video, re-recorded per renderer: %RENDERER% / %RENDERER_SHORT% anywhere in the script or the
// strings (window titles, pills, cards) is the renderer's name (scenes/renderers.json).
const renderers = json(resolve(here, 'scenes/renderers.json'));
const R = renderers[process.env.RENDERER || 'lumo'];
if (!R) throw new Error(`unknown RENDERER ${process.env.RENDERER} (scenes/renderers.json)`);
// %OTHER_RENDERERS%: every other renderer, spoken form ("A, B, C or D"), as in the narration and subtitles.
// A script's `notOn` ({ renderer: reason }) leaves out the renderers that cannot do what it shows.
const notOn = json(resolve(chDir, 'script.json')).notOn || {};
const otherNames = Object.entries(renderers).filter(([k]) => k !== (process.env.RENDERER || 'lumo') && !(k in notOn)).map(([, v]) => v.spoken);
const OTHERS = otherNames.slice(0, -1).join(', ') + ' or ' + otherNames.at(-1);
const forRenderer = (text) => text.replaceAll('%OTHER_RENDERERS%', OTHERS).replaceAll('%RENDERER_SHORT%', R.short).replaceAll('%RENDERER%', R.name);
const script = JSON.parse(forRenderer(read(`${chDir}/script.json`)));
// Release notes shared by every chapter (one place to flip when a release ships), then the chapter's own strings.
const releasePath = resolve(here, `scenes/release.${lang}.json`);
const strings = { ...(existsSync(releasePath) ? json(releasePath) : {}), ...json(`${chDir}/strings.${lang}.json`) };
for (const k of Object.keys(strings)) if (typeof strings[k] === 'string') strings[k] = forRenderer(strings[k]);
const svg = read(resolve(here, 'scenes/mateu-mark.svg'));   // Mateu's mark (copied from mateu/doc/public/favicon.svg)
const logo = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

/** A real file's excerpt: { file, from, to } — line numbers (1-based) or regexes (first match; `to` after `from`). */
/** Definition files may be named *.ec.yaml (preferred), *.yaml or *.ec: a script names one, the real one is used. */
export function resolveFile(file, root = repo) {
  const base = file.replace(/\.ec\.yaml$|\.yaml$|\.ec$/, '');
  const options = base === file ? [file] : [`${base}.ec.yaml`, `${base}.yaml`, `${base}.ec`];
  const found = options.find((f) => existsSync(resolve(root, f)));
  if (!found) throw new Error(`no file ${options.join(' | ')}`);
  return found;
}
export function excerpt(spec) {
  // spec.root (optional): another project the file belongs to, relative to this one; the file is shown relative to it
  const root = spec.root ? resolve(repo, spec.root) : repo;
  spec = { ...spec, file: resolveFile(spec.file, root) };
  const all = read(resolve(root, spec.file)).replace(/\n$/, '').split('\n');
  const find = (v, start) => { if (typeof v === 'number') return v - 1; const i = all.findIndex((l, j) => j >= start && new RegExp(v).test(l)); if (i < 0) throw new Error(`${spec.file}: no line /${v}/`); return i; };
  const a = spec.from == null ? 0 : find(spec.from, 0);
  const b = spec.to == null ? all.length - 1 : find(spec.to, a + 1);
  return { file: spec.file, first: a + 1, lines: all.slice(a, b + 1) };
}

function data() {
  if (flag('thumb')) return { chapter: script.chapter, lang, strings, logo, duration: 1, scenes: [{ id: 'thumb', view: 'thumb', spec: {}, start: 0, dur: 1, cues: [] }], code: {}, term: {}, live: {} };
  const tl = json(`${build}/timeline.json`);
  const byId = Object.fromEntries(script.scenes.map((s) => [s.id, s]));
  const scenes = tl.scenes.map((s) => ({ ...s, view: byId[s.id].view, spec: byId[s.id].spec || {} }));
  const code = {}, term = {}, live = {};
  for (const s of script.scenes) if (s.code) code[s.id] = excerpt(s.code);
  for (const dir of [`${build}/term`, resolve(here, `build/${key}/term`)]) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) if (f.endsWith('.json')) term[f.replace(/\.json$/, '')] ??= json(`${dir}/${f}`);
  }
  for (const s of scenes) if (s.view === 'live' || s.spec.clip) {   // spec.clip: frames of a supplied recording (live/<scene>)
    const idx = `${build}/live/${s.id}/index.json`;
    if (!existsSync(idx)) throw new Error(`missing ${idx}: run record-live.mjs ${chapter} ${lang}`);
    { const ix = json(idx); live[s.id] = { dir: `../build/${key}/${lang}/live/${s.id}`, viewport: ix.viewport, origin: ix.origin, frames: ix.frames }; }
  }
  // spec.clips: short screen recordings placed next to a diagram box ({box, dir, at, to}); frames in <build>/<dir>/index.json
  const clips = {};
  for (const s of scenes) for (const c of s.spec.clips || []) {
    const idx = `${build}/${c.dir}/index.json`;
    if (!existsSync(idx)) throw new Error(`missing ${idx}`);
    const ix = json(idx); clips[c.dir] = { dir: `../build/${key}/${lang}/${c.dir}`, viewport: ix.viewport, frames: ix.frames };
  }
  // The console window's title and the terminal prompt: the chapter's app (script.json `port`, `prompt`), else the workshop's.
  const host = script.port ? `localhost:${script.port}` : undefined;
  return { chapter: script.chapter, lang, strings, logo, duration: tl.duration, scenes, code, term, live, clips, host, prompt: script.prompt };
}

const DATA = data();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => { console.error('page error:', e.message); process.exitCode = 1; });
await page.addInitScript((d) => { window.DATA = d; }, DATA);
await page.goto('file://' + resolve(here, 'scenes/player.html'));
await page.addScriptTag({ path: resolve(here, 'scenes/views.js') });
if (existsSync(`${chDir}/scenes.js`)) await page.addScriptTag({ path: `${chDir}/scenes.js` });
await page.addScriptTag({ path: resolve(here, 'scenes/series.js') });
if (process.exitCode) throw new Error('the player failed to boot');
await page.evaluate(() => window.ready);
await page.evaluate(() => window.render(0));
await page.waitForTimeout(300);

async function frameAt(t) {
  await page.evaluate((tt) => window.render(tt), t);
  await page.evaluate(() => window.pending);
  for (let i = 0; ; i++) {
    try { return await page.screenshot({ type: 'png', animations: 'disabled', timeout: 180000 }); }
    catch (e) { if (i >= 2) throw e; console.warn(`  ! screenshot at t=${t.toFixed(2)} retried: ${e.message.split('\n')[0]}`); }
  }
}

if (flag('thumb')) {
  const p = resolve(here, `build/${key}/thumb-${lang}.png`);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, await frameAt(0.5));
  console.log('thumb', p);
  await browser.close(); process.exit(0);
}

const stills = arg('stills', null);
if (stills) {
  mkdirSync(`${build}/stills`, { recursive: true });
  for (const s of stills.split(',').map(Number)) {
    const p = `${build}/stills/t${s.toFixed(2).padStart(7, '0')}.png`;
    writeFileSync(p, await frameAt(s));
    console.log('still', p);
  }
  await browser.close(); process.exit(0);
}

const from = Number(arg('from', 0)), to = Number(arg('to', DATA.duration));
const out = resolve(here, arg('out', `${build}/video.mp4`));
mkdirSync(dirname(out), { recursive: true });
// Near-lossless intermediate (yuv444p, CRF 8); the final encode happens in assemble.sh.
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-',
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '8', '-pix_fmt', 'yuv444p', '-r', String(FPS), out], { stdio: ['pipe', 'inherit', 'inherit'] });
const first = Math.round(from * FPS), last = Math.round(to * FPS);
const started = Date.now();
// A caption (pill) over the pointer hides what is being clicked or pointed at: warned once per scene and pill.
const covered = new Map();
const checkCaptions = () => page.evaluate(() => {
  const p = window.__pointer; if (!p) return null;
  for (const e of document.querySelectorAll('.pill')) {
    if (Number(getComputedStyle(e).opacity) < 0.5) continue;
    const r = e.getBoundingClientRect(), m = 12;
    if (p.x > r.left - m && p.x < r.right + m && p.y > r.top - m && p.y < r.bottom + m) return { scene: p.scene, text: e.textContent.trim().slice(0, 40) };
  }
  return null;
});
for (let f = first; f < last; f++) {
  const png = await frameAt(f / FPS);
  if (f % 6 === 0) { const hit = await checkCaptions(); if (hit) { const k = `${hit.scene}|${hit.text}`; if (!covered.has(k)) covered.set(k, f / FPS); } }
  if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
  if ((f - first) % (FPS * 10) === 0) console.log(`  t=${(f / FPS).toFixed(0)}s  ${(((f - first) / (last - first)) * 100).toFixed(0)}%  ${((Date.now() - started) / 1000).toFixed(0)}s`);
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
await browser.close();
for (const [k, t] of covered) { const [scene, text] = k.split('|'); console.warn(`! caption "${text}" covers the pointer in scene "${scene}" at ${t.toFixed(1)} s: move the pill`); }
console.log('video', out, `${((Date.now() - started) / 1000).toFixed(0)}s`);
