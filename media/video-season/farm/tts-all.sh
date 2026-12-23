#!/usr/bin/env bash
# Inside the farm container: voice every chapter of <list> for every renderer into the shared cache
# /farm/tts-cache/<chapter-key>/ (tts.py names a WAV by the hash of its text: sentences shared by the
# renderers are voiced once, only those naming the renderer again). Needs no Explorer, no release.
#   tts-all.sh <chapters file> [renderers]   e.g. tts-all.sh /farm/chapters-vm1.txt "lumo aura redwood primer ui5 slds"
set -uo pipefail
list="$1"; rs="${2:-lumo aura redwood primer ui5 slds}"
cd /farm/mateu/media/video-season
while read -r ch; do
  [ -n "$ch" ] || continue
  cache="/farm/tts-cache/${ch//\//-}"; mkdir -p "$cache"
  for r in $rs; do
    t0=$(date +%s)
    if RENDERER="$r" /tools/venv/bin/python -I scripts/tts.py "chapters/$ch/script.json" en "$cache" > /tmp/tts.log 2>&1; then
      echo "OK $ch $r $(( $(date +%s) - t0 ))s"
    else echo "FAIL $ch $r"; tail -5 /tmp/tts.log; fi
  done
done < "$list"
