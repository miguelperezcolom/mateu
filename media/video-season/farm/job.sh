#!/usr/bin/env bash
# Inside the farm container: start the Explorer for <renderer> on :8640 (the container's own localhost,
# so two jobs never share a port), render one video with media/video-season/render.sh, stop the Explorer.
set -euo pipefail
v="$1"; r="$2"; ch="$3"
jar=/farm/jars/explorer-$v-$r.jar; [ -f "$jar" ] || { echo "no $jar (farm.sh explorer $v $r)"; exit 1; }
java -Xmx1536m -jar "$jar" --server.port=8640 > /tmp/explorer.log 2>&1 &
ex=$!; trap 'kill $ex 2>/dev/null || true' EXIT
for i in $(seq 1 120); do curl -sf -o /dev/null http://localhost:8640/ && break; sleep 1; done
curl -sf -o /dev/null http://localhost:8640/ || { echo "Explorer did not start"; tail -50 /tmp/explorer.log; exit 1; }
echo "Explorer $v/$r up after ${i}s"
cd /farm/mateu/media/video-season
key="${ch//\//-}-$r"; b="build/$key/en"; cache="/farm/tts-cache/${ch//\//-}"
# Seed the narration from the shared cache (identical sentences are not voiced again).
if [ -d "$cache" ]; then mkdir -p "$b/audio" && cp -r --update=none "$cache"/. "$b/audio"/; fi
t0=$(date +%s)
MATEU_VERSION="$v" RENDERER="$r" TOOLS=/tools OUT="/farm/out/$v/$r" KEEP=1 ./render.sh "$ch" en
[ -f "$b/lookups.txt" ] && cat "$b/lookups.txt" >> /farm/logs/lookups.tsv   # word() fallbacks / several matches, for the reviewer
if [ -n "${RECORD_ONLY:-}" ]; then rm -rf "$b/live"; echo "dry run ok: $v $r $ch ($(( $(date +%s) - t0 ))s)"; exit 0; fi
mkdir -p "$cache" && (cd "$b/audio" && find . -name '*.wav' -exec cp --parents --update=none {} "$cache"/ \;)
rm -rf "$b/live" "$b/audio"/*/*.wav "$b/narration.wav" "$b/video.mp4" "$b/stills"   # what render.sh drops without KEEP
rm -rf "/farm/out/$v/$r/$key-check"; cp -r "build/$key/en/check" "/farm/out/$v/$r/$key-check"
echo "render time $(( $(date +%s) - t0 ))s"
