// The YouTube texts, for the owner to review — nothing is uploaded. Title and description come from
// script.json `youtube` (%RENDERER% → the renderer's name); chapter marks from the timeline; a renderer's
// `disclaimer` (scenes/renderers.json: Redwood's trademark line) closes every description of its videos.
//   node scripts/youtube.mjs <NN> <out dir>   → <out>/chNN-youtube.md
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [chapter, out] = process.argv.slice(2);
// The build key: <family>-<slug>-<renderer> (render.sh exports KEY), so one script renders once per renderer.
const key = process.env.KEY || `${chapter.replace(/\//g, "-")}-${process.env.RENDERER || "lumo"}`;
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const script = json(resolve(here, `chapters/${chapter}/script.json`));
const tl = json(resolve(here, `build/${key}/en/timeline.json`));
const RS = JSON.parse(readFileSync(resolve(here, 'scenes/renderers.json'), 'utf8'));
const R = RS[process.env.RENDERER || 'lumo'];
const otherNames = Object.entries(RS).filter(([k]) => k !== (process.env.RENDERER || 'lumo') && !(k in (script.notOn || {}))).map(([, v]) => v.spoken);
const OTHERS = otherNames.slice(0, -1).join(', ') + ' or ' + otherNames.at(-1);
// MATEU_VERSION (the farm's job.sh sets it): the release the video was filmed on, for the description's
// "running Mateu X.Y.Z" (the scripts say 3.3.0, where the Lumo videos were filmed)
const VERSIONED = (v) => (process.env.MATEU_VERSION ? v.replace(/running Mateu \d+\.\d+\.\d+/g, `running Mateu ${process.env.MATEU_VERSION}`) : v);
const sub = (v) => (typeof v === 'string' ? VERSIONED(v).replaceAll('%OTHER_RENDERERS%', OTHERS).replaceAll('%RENDERER%', R.name).replaceAll('%RENDERER_SHORT%', R.short) : v);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const byId = Object.fromEntries(tl.scenes.map((s) => [s.id, s]));
const marks = script.youtubeChapters.map((c) => ({ t: byId[c.at].start, label: sub(c.en) }));
marks[0].t = 0;
for (let i = 1; i < marks.length; i++) if (marks[i].t - marks[i - 1].t < 10) console.warn(`! youtube chapter "${marks[i - 1].label}" is under 10 s`);
// YouTube shows chapters only from three marks up (the first at 0:00, each at least 10 s): fewer, no list
const chaptersBlock = marks.length >= 3 ? `Chapters:\n${marks.map((m) => `${mmss(m.t)} ${m.label}`).join('\n')}\n\n` : '';
if (marks.length < 3) console.warn(`! ${marks.length} chapter mark(s): the description has no chapter list (YouTube needs three)`);
const y = Object.fromEntries(Object.entries(script.youtube).map(([k, v]) => [k, sub(v)]));
const md = `# ${y.title}

Nothing is uploaded by the pipeline: these are the texts for the owner's review.

- **Video:** \`${key}-en.mp4\` (${mmss(tl.duration)}), 1920×1080, 30 fps, no music
- **Title:** ${y.title}
- **Audio:** English · synthetic voice ${tl.voice} (${tl.engine})
- **Subtitles:** \`${key}-en.srt\` (sidecar, not burned in)
- **Thumbnail:** \`${key}-thumb.png\` (1280×720)
- **Playlist:** ${y.playlist}
${y.notes ?? ''}

## Description

\`\`\`
${y.description}

${chaptersBlock}${y.footer ?? 'Every screen is real: the deployed demo, the real source files, real commands and their real output. Voice: synthetic (Kokoro, local).'}${R.disclaimer ? `\n\n${R.disclaimer}` : ''}
\`\`\`
`;
writeFileSync(resolve(out, `${key}-youtube.md`), md);
console.log('youtube', resolve(out, `${key}-youtube.md`));
