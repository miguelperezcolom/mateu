#!/usr/bin/env bash
# The ≤ 10 MB copy for the Chrome-extension upload (the master stays as is): two-pass x264 at the bitrate
# that fits 9.4 MB with 96 kb/s audio; copies the master when it is already small enough.
#   scripts/upload-size.sh <master.mp4> <out.mp4>
set -euo pipefail
in="$1"; out="$2"; limit=$((10 * 1000 * 1000)); target_kbit=$((9400 * 8))
size=$(stat -f%z "$in" 2>/dev/null || stat -c%s "$in")
if [ "$size" -le "$limit" ]; then cp "$in" "$out"; echo "upload copy = master ($size bytes)"; exit 0; fi
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$in")
vk=$(python3 -c "print(max(300, int($target_kbit / $dur - 96)))")
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
ffmpeg -y -loglevel error -i "$in" -c:v libx264 -preset slow -b:v "${vk}k" -pass 1 -passlogfile "$tmp/p" -an -f mp4 /dev/null
ffmpeg -y -loglevel error -i "$in" -c:v libx264 -preset slow -b:v "${vk}k" -pass 2 -passlogfile "$tmp/p" -pix_fmt yuv420p \
  -c:a aac -b:a 96k -ar 48000 -movflags +faststart "$out"
echo "upload copy $out: $(stat -f%z "$out" 2>/dev/null || stat -c%s "$out") bytes (video ${vk} kb/s)"
