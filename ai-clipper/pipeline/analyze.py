#!/usr/bin/env python3
"""Print an analysis sheet for picking clip moments.

Usage:
  python3 analyze.py <media (video or audio)> <whisper.json> [--window 10]

Outputs two blocks to stdout:
  1. ENERGY  - EBU R128 short-term loudness averaged per window (LUFS), with a bar.
               Loudest windows = hype (drops, crowd singing, choruses).
  2. LYRICS  - transcript segments with mm:ss timestamps; repeated lines are flagged (xN)
               because repeated lines are almost always the chorus/hook.
"""
import json
import re
import subprocess
import sys
from collections import Counter


def mmss(t):
    return f"{int(t // 60):02d}:{t % 60:04.1f}"


def loudness(media, window):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", media, "-vn", "-af",
                        "ebur128=metadata=1,ametadata=print:key=lavfi.r128.S:file=-", "-f", "null", "-"],
                       capture_output=True, text=True, check=True)
    buckets = {}
    for t, s in re.findall(r"pts_time:([\d.]+)\s*\n\s*lavfi\.r128\.S=(-?[\d.]+)", r.stdout):
        buckets.setdefault(int(float(t) // window), []).append(float(s))
    return {k * window: sum(v) / len(v) for k, v in sorted(buckets.items())}


def main():
    media, wj = sys.argv[1], sys.argv[2]
    window = int(sys.argv[sys.argv.index("--window") + 1]) if "--window" in sys.argv else 10
    energy = loudness(media, window)
    top = sorted(energy.values(), reverse=True)
    cutoff = top[max(0, len(top) // 10 - 1)] if top else 0  # top 10% windows
    print(f"== ENERGY (short-term LUFS per {window}s, * = top 10%) ==")
    for t, v in energy.items():
        print(f"{mmss(t)} {v:6.1f} {'#' * max(0, int((v + 30) * 2))}{' *' if v >= cutoff else ''}")

    segs = json.load(open(wj))["segments"]
    norm = lambda s: re.sub(r"[^a-z0-9ăâîșțşţ ]", "", s.lower()).strip()
    counts = Counter(norm(s["text"]) for s in segs)
    print("\n== LYRICS (xN = line repeats N times -> likely chorus/hook) ==")
    for s in segs:
        txt = s["text"].strip()
        if not txt or re.fullmatch(r"[\d. ]+", txt):
            continue
        n = counts[norm(txt)]
        print(f"{mmss(s['start'])}-{mmss(s['end'])} {txt[:90]}{f'  x{n}' if n > 1 else ''}")


if __name__ == "__main__":
    main()
