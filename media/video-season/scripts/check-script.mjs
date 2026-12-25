// Fails a render early (after the timeline, before anything is recorded) on what a reviewer would catch:
//   - two scenes with the same id (the timeline and the recording mix them up: a scene twice, a card lost)
//   - YouTube chapter marks less than 10 s apart, or pointing at no scene (YouTube then drops them all)
//   - a code scene showing a design system's own names ("vaadin:" icons, "--lumo-" variables) in a video
//     whose narration or cards say the declaration names no design system
//
//   node scripts/check-script.mjs <script.json> [timeline.json]   (exit 1 with the reasons)
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(here, '..', '..');
export const MIN_CHAPTER = 10;
const NO_DESIGN_SYSTEM = /names (no|a) design system|no design system/i;
const DESIGN_SYSTEM_NAMES = /vaadin:|--lumo-/;

export function problems(script, timeline, strings = {}, readLines = () => []) {
  const out = [];
  const ids = script.scenes.map((s) => s.id);
  for (const id of new Set(ids)) if (ids.filter((x) => x === id).length > 1) out.push(`two scenes are called "${id}"`);
  const chapters = script.youtubeChapters ?? [];
  const at = chapters.map((c) => c.at);
  for (const c of chapters) if (!ids.includes(c.at)) out.push(`chapter "${c.en}" points at no scene ("${c.at}")`);
  for (const id of new Set(at)) if (at.filter((x) => x === id).length > 1) out.push(`two chapters start at scene "${id}"`);
  if (timeline) {
    const start = Object.fromEntries(timeline.scenes.map((s) => [s.id, s.start]));
    const marks = chapters.map((c, i) => ({ t: i === 0 ? 0 : start[c.at], label: c.en })).filter((m) => m.t !== undefined);
    for (let i = 1; i < marks.length; i++) {
      const d = marks[i].t - marks[i - 1].t;
      if (d < MIN_CHAPTER) out.push(`chapter "${marks[i - 1].label}" lasts ${d.toFixed(1)} s (YouTube needs ${MIN_CHAPTER} s)`);
    }
    if (marks.length) {
      const last = timeline.duration - marks[marks.length - 1].t;
      if (last < MIN_CHAPTER) out.push(`the last chapter "${marks[marks.length - 1].label}" lasts ${last.toFixed(1)} s (YouTube needs ${MIN_CHAPTER} s)`);
    }
  }
  const said = JSON.stringify(script.scenes.map((s) => s.narration)) + JSON.stringify(strings);
  if (NO_DESIGN_SYSTEM.test(said)) {
    for (const sc of script.scenes) {
      if (!sc.code) continue;
      const shown = readLines(sc.code.file).slice(sc.code.from - 1, sc.code.to).join('\n');
      const m = shown.match(DESIGN_SYSTEM_NAMES);
      if (m) out.push(`code scene "${sc.id}" shows "${m[0]}" while the video says the declaration names no design system`);
    }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [scriptPath, timelinePath] = process.argv.slice(2);
  const script = JSON.parse(readFileSync(scriptPath, 'utf8'));
  const timeline = timelinePath ? JSON.parse(readFileSync(timelinePath, 'utf8')) : null;
  let strings = {};
  try { strings = JSON.parse(readFileSync(resolve(dirname(scriptPath), 'strings.en.json'), 'utf8')); } catch { /* none */ }
  const readLines = (f) => { try { return readFileSync(resolve(repo, f), 'utf8').split('\n'); } catch { return []; } };
  const found = problems(script, timeline, strings, readLines);
  if (found.length) {
    console.error(`✗ ${scriptPath}:\n  - ${found.join('\n  - ')}`);
    process.exit(1);
  }
  console.log(`script check: ok${timeline ? ` (${(script.youtubeChapters ?? []).length} chapters, ${timeline.duration.toFixed(1)} s)` : ''}`);
}
