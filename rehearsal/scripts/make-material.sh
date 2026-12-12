#!/usr/bin/env bash
# PLACEHOLDER demo material for the Clip Studio. These files are synthetic (moving gradients + a synthesized beat)
# and carry NO burnt-in text (this ffmpeg build has no drawtext). Swap them for real footage with the same file
# names (or change kits.video_url in seed.ts). The seeded moments in src/db/seed.ts sit inside the louder/brighter
# sections rendered here; keep the LOUD windows below in step with them.
#
#   scripts/make-material.sh            renders into public/material/
set -euo pipefail
FF=${FFMPEG:-/opt/homebrew/bin/ffmpeg}
OUT="$(cd "$(dirname "$0")/.." && pwd)/public/material"
mkdir -p "$OUT"

# render <name> <WxH> <seconds> <bpm> <bass_hz> <speed> <c0> <c1> <c2> <loud windows "a-b,c-d">
render() {
  local name=$1 size=$2 dur=$3 bpm=$4 bass=$5 speed=$6 c0=$7 c1=$8 c2=$9 loud=${10}
  # between(t,a,b)+between(...) over the loud windows
  local bt="0"
  IFS=',' read -ra W <<<"$loud"
  for w in "${W[@]}"; do bt="$bt+between(t,${w%-*},${w#*-})"; done
  local per; per=$(awk -v b="$bpm" 'BEGIN{printf "%.4f", 60/b}')
  # gain: quiet bed 0.35, louder sections 1.0 (smooth edges are not needed for a placeholder)
  local gain="(0.35+0.65*min(1,$bt))"
  local kick="sin(2*PI*(48+90*exp(-40*mod(t,$per)))*mod(t,$per))*exp(-9*mod(t,$per))"
  local hat="0.12*(random(0)-0.5)*exp(-60*mod(t+$per/2,$per/2))"
  local pad="0.10*sin(2*PI*$bass*t)*(0.7+0.3*sin(2*PI*t/($per*8)))+0.04*sin(2*PI*$bass*3*t)"
  local aexpr="$gain*(0.55*$kick+$hat+$pad)"
  "$FF" -y -v error \
    -f lavfi -i "gradients=s=${size}:d=${dur}:r=24:speed=${speed}:c0=${c0}:c1=${c1}:c2=${c2}:nb_colors=3" \
    -f lavfi -i "aevalsrc='${aexpr}':s=44100:d=${dur}:c=mono" \
    -vf "eq=brightness='-0.12+0.30*min(1,${bt})':saturation='0.9+0.5*min(1,${bt})':eval=frame,format=yuv420p" \
    -c:v libx264 -crf 31 -preset slow -g 48 -r 24 -movflags +faststart \
    -c:a aac -b:a 56k -ar 44100 -ac 1 -shortest "$OUT/$name.mp4"
  # poster: a frame inside the first loud window
  local ps="${W[0]%-*}"; ps=$((ps + 2))
  "$FF" -y -v error -ss "$ps" -i "$OUT/$name.mp4" -frames:v 1 -q:v 4 "$OUT/$name.jpg"
  ls -l "$OUT/$name.mp4" "$OUT/$name.jpg" | awk '{printf "%s  %.2f MB\n", $NF, $5/1048576}'
}

#      name                     size      s    bpm bass speed  colours                      loud windows (seconds)
# concert-galaxia.mp4/.jpg is the real GalaXia set (from the 1080p60 original: scale=-2:720, fps=30, x264 veryfast crf 26,
# aac 128k, faststart; poster = frame at 8:23), so it is no longer rendered here.
render studio-levitate          1280x720  60   92  49  0.012  0x0b1f33 0x1f6f8b 0xe8b04a   "10-24,28-44,48-58"
render backstage                720x1280  45   100 52  0.018  0x2b0f1e 0x7a3b69 0xf2c14e   "4-18,26-42"
# levitate-videoclip.mp4/.jpg is the real music video (from the 1440x1080 original: scale=-2:720, x264 crf 25, aac 128k,
# faststart; poster = frame at 0:30), so it is no longer rendered here.
