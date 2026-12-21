#!/usr/bin/env bash
# One frame every 3 s of a finished video, and review sheets of 6 of them (2×3) for the frame check:
# nothing clipped, overlapping, empty or broken. Somebody LOOKS at every sheet before an upload.
#   scripts/check-frames.sh <video.mp4> <out dir>     → <out>/fNNN.jpg + <out>/sheet-N.jpg
set -euo pipefail
in="$1"; d="$2"; rm -rf "$d"; mkdir -p "$d"
ffmpeg -y -loglevel error -i "$in" -vf "fps=1/3,scale=960:-1" "$d/f%03d.jpg"
n=$(ls "$d"/f*.jpg | wc -l | tr -d ' ')
for ((s = 1, k = 0; s <= n; s += 6, k++)); do
  ffmpeg -y -loglevel error -start_number "$s" -i "$d/f%03d.jpg" -vf "scale=800:-1,tile=2x3:padding=4:color=red" -frames:v 1 -update 1 "$d/sheet-$k.jpg"
done
echo "check: $n frames, $(ls "$d"/sheet-*.jpg | wc -l | tr -d ' ') sheets in $d"
