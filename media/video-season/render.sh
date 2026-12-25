#!/usr/bin/env bash
# Renders one video of the season on one renderer:
#   RENDERER=lumo ./render.sh components/text-fields en
#     → $OUT/components-text-fields-lumo-en.mp4, -en.srt, -thumb.png, -youtube.md, -upload.mp4 (≤ 10 MB)
# (the pipeline of the Mateu deep dives, itself a copy of the EventConductor video pipeline, generalised:
#  one script per video under chapters/<family>/<slug>/, the renderer is a parameter)
#   1 tts        narration → build/<key>/en/audio (cached per sentence)
#   2 timeline   scene lengths = the narration (+ padding)
#   3 record     the real Explorer filmed frame by frame (Playwright, paused clock)
#   4 render     HTML scenes + recorded frames → silent video
#   5 audio/srt  narration mix; .srt sidecar (not burned in)
#   6 assemble   master + thumbnail + YouTube texts + the ≤ 10 MB upload copy
#   7 check      a frame every 3 s → build/<key>/en/check/ (LOOK at them before anything is uploaded)
# Env: RENDERER (lumo), PORT (8640: the Explorer), NO_EXPLORER=1 (films no Explorer), OUT (build/out), SKIP_RECORD=1 (reuse frames),
#      ONLY=scene,… (record some scenes), RECORD_ONLY=1 (a dry run: stop after recording), TOOLS (Kokoro venv dir), KEEP=1 (keep the intermediate frames/wavs).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; cd "$here"
ch="${1:?video, e.g. components/text-fields}"; lang="${2:-en}"
[ "$lang" = en ] || { echo "English only"; exit 1; }
export RENDERER="${RENDERER:-lumo}"
export KEY="${ch//\//-}-$RENDERER"
TOOLS="${TOOLS:-$here/build/tools}"; OUT="${OUT:-$here/build/out}"
PYV="$TOOLS/venv/bin/python"; export HF_HOME="${HF_HOME:-$TOOLS/hf}"
[ -x "$PYV" ] || { echo "no TTS venv at $TOOLS (set TOOLS, or run ./setup.sh)"; exit 1; }
[ -f "chapters/$ch/script.json" ] || { echo "no chapters/$ch/script.json"; exit 1; }
b="build/$KEY/$lang"; mkdir -p "$b" "$OUT"
cfg() { node -e "const s=JSON.parse(require('fs').readFileSync('chapters/$ch/script.json','utf8')); const v=($1); if (v!=null) console.log(v)"; }

echo "== 1 tts"
"$PYV" -I scripts/tts.py "chapters/$ch/script.json" "$lang" "$b/audio" 2>&1 | grep -vE 'Warning|warn|^\s*$|WeightNorm|dropout' || true
echo "== 2 timeline"
node scripts/timeline.mjs "chapters/$ch/script.json" "$b/audio/timing.json" "$b/timeline.json"
node scripts/check-script.mjs "chapters/$ch/script.json" "$b/timeline.json"   # duplicate scenes, chapters < 10 s, contradictions
echo "== 3 record"
if [ -z "${SKIP_RECORD:-}" ]; then
  # NO_EXPLORER=1: a video that films something else (the deploy series: a compose stack, a native app)
  [ -n "${NO_EXPLORER:-}" ] || curl -sf -o /dev/null "http://localhost:${PORT:-8640}/" || { echo "the Explorer is not answering on :${PORT:-8640} (demo/demo-explorer)"; exit 1; }
  node scripts/record-live.mjs "$ch" "$lang"
fi
[ -n "${RECORD_ONLY:-}" ] && { echo "record only (a dry run): every scene recorded"; exit 0; }
echo "== 4 render"
node scripts/render-video.mjs "$ch" "$lang"
echo "== 5 audio + subtitles"
"$PYV" -I scripts/mix.py "$b/timeline.json" "$b/audio" "$b/narration.wav"
node scripts/srt.mjs "$ch" "$lang"
echo "== 6 assemble"
scripts/assemble.sh "$ch" "$lang" "$OUT"
node scripts/render-video.mjs "$ch" "$lang" --thumb >/dev/null
ffmpeg -y -loglevel error -i "build/$KEY/thumb-$lang.png" -vf scale=1280:720 "$OUT/$KEY-thumb.png"
node scripts/youtube.mjs "$ch" "$OUT"
scripts/upload-size.sh "$OUT/$KEY-$lang.mp4" "$OUT/$KEY-$lang-upload.mp4"
echo "== 7 frames to check"
scripts/check-frames.sh "$OUT/$KEY-$lang.mp4" "$b/check"
if [ -z "${KEEP:-}" ]; then   # keep the disk tidy: the frames and wavs can be re-made (SKIP_RECORD needs KEEP=1)
  rm -rf "$b/live" "$b/audio"/*.wav "$b/narration.wav" "$b/video.mp4" "$b/stills"
fi
echo "done: $OUT/$KEY-$lang.mp4"
