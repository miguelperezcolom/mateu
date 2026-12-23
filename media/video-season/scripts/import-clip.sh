#!/usr/bin/env bash
# Imports a screen recording made by hand (the owner's browser, logged in to a cloud console) as the frames of
# one live scene, so render.sh composites it like a filmed one:
#   scripts/import-clip.sh deploy/netlify netlify-deploys ~/Movies/netlify.mov [start-seconds]
#     → build/<key>/en/live/<scene>/NNNNN.jpg + index.json (30 fps, viewport 1600×900, camera centred, zoom 1)
# The scene keeps the length its narration gives it (timeline.json: run render.sh once, or tts + timeline):
# the clip is cut from start-seconds; a clip shorter than the scene holds its last frame.
# Record a 1600×900 browser window (16:9), nothing but the page in frame; see the episode's SHOTS.md for what
# must stay off-screen. Then render without re-filming the rest: SKIP_RECORD=1 KEEP=1 ./render.sh <chapter> en
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"; cd "$here"
ch="${1:?chapter, e.g. deploy/netlify}"; scene="${2:?scene id}"; src="${3:?recording}"; ss="${4:-0}"
key="${KEY:-${ch//\//-}-${RENDERER:-lumo}}"; b="build/$key/en"
[ -f "$b/timeline.json" ] || { echo "no $b/timeline.json: run the tts + timeline steps first (render.sh)"; exit 1; }
dur=$(node -e "const t=require('./$b/timeline.json'); const s=t.scenes.find(s=>s.id==='$scene'); if(!s) {console.error('no scene $scene'); process.exit(1)} console.log(s.dur)")
out="$b/live/$scene"; rm -rf "$out"; mkdir -p "$out"
# 3200×1800 = the 1600×900 viewport at scale 2, letterboxed if the recording is not 16:9
ffmpeg -loglevel error -ss "$ss" -i "$src" -t "$dur" -r 30 \
  -vf "scale=3200:1800:force_original_aspect_ratio=decrease,pad=3200:1800:(ow-iw)/2:(oh-ih)/2:color=white" \
  -q:v 3 "$out/%05d.jpg"
node -e "
const fs=require('fs'); const n=Math.round($dur*30); const have=fs.readdirSync('$out').filter(f=>f.endsWith('.jpg')).sort();
if(!have.length) { console.error('no frames extracted'); process.exit(1) }
const frames=[...Array(n)].map((_,i)=>({ f: have[Math.min(i, have.length-1)], cam: { cx: 800, cy: 450, z: 1 } }));
fs.writeFileSync('$out/index.json', JSON.stringify({ fps: 30, viewport: { w: 1600, h: 900 }, scale: 2, origin: 'owner recording', frames }));
console.log('$scene: '+have.length+' frames from the recording'+(have.length<n?', last one held to '+n:'')+' ('+$dur+' s)');"
