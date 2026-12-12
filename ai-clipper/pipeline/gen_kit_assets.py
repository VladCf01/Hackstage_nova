#!/usr/bin/env python3
"""Precompute what the Clip Studio app needs for one long-form video (design-lab platform integration).

Usage:
  python3 gen_kit_assets.py <video.mp4> <whisper.json> <moments.json> <out_dir> <name> [--lyrics-fix lay=let,Lay=Let]

Writes into out_dir (the app's public/material/):
  <name>.words.json    [[word, start_s, end_s], ...] whole video, clitics glued, each moment's `fix` applied inside
                       that moment, optional global lyric fixes (e.g. Whisper "lay" -> "let")
  <name>.reframe.json  {"src": [w, h], "shots": [...]} face-tracked 9:16 plan for the WHOLE video (reframe.plan),
                       times on the source timeline; the app crops / pans / blurs per shot like make_clips --layout track
  <name>.energy.json   {"window": 10, "lufs": {"0": -23.1, ...}} short-term loudness per 10 s (hype signal)
  <name>.jpg           poster (frame inside the best moment)
"""
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from analyze import loudness  # noqa: E402
from reframe import plan  # noqa: E402


def words_all(whisper, moments, global_fix):
    out = []
    for seg in whisper["segments"]:
        for w in seg.get("words", []):
            t = w["word"].strip()
            if not t:
                continue
            if t.startswith("-") and out:
                out[-1][0] += t
                out[-1][2] = round(w["end"], 2)
                continue
            out.append([t, round(w["start"], 2), round(w["end"], 2)])
    for item in out:
        core = item[0].strip(",.!?;:…")
        mid = (item[1] + item[2]) / 2
        fix = dict(global_fix)
        for m in moments:
            if m["start"] <= mid <= m["end"]:
                fix.update({k: v for k, v in (m.get("fix") or {}).items()})
        if core in fix or core.lower() in {k.lower() for k in fix}:
            rep = fix.get(core, next((v for k, v in fix.items() if k.lower() == core.lower()), core))
            item[0] = item[0].replace(core, rep) if rep else ""
    return [w for w in out if w[0]]


def main():
    video, wj, mj, out_dir, name = sys.argv[1], sys.argv[2], sys.argv[3], Path(sys.argv[4]), sys.argv[5]
    gfix = {}
    if "--lyrics-fix" in sys.argv:
        for pair in sys.argv[sys.argv.index("--lyrics-fix") + 1].split(","):
            a, b = pair.split("=")
            gfix[a] = b
    out_dir.mkdir(parents=True, exist_ok=True)
    whisper = json.load(open(wj))
    mom = json.load(open(mj))["moments"]

    words = words_all(whisper, mom, gfix)
    (out_dir / f"{name}.words.json").write_text(json.dumps(words, ensure_ascii=False, separators=(",", ":")))
    print(f"{name}: {len(words)} words", flush=True)

    best = max(mom, key=lambda m: m.get("score", 0))
    t = (best["start"] + best["end"]) / 2
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", video, "-frames:v", "1", "-vf", "scale=-2:720",
                    "-q:v", "3", str(out_dir / f"{name}.jpg")], check=True)

    lufs = loudness(video, 10)
    (out_dir / f"{name}.energy.json").write_text(json.dumps({"window": 10, "lufs": {str(int(k)): round(v, 1) for k, v in lufs.items()}}))
    print(f"{name}: energy {len(lufs)} windows", flush=True)

    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video],
                               capture_output=True, text=True, check=True).stdout)
    p = plan(video, 0.0, dur)
    for s in p["shots"]:
        s["t0"], s["t1"] = round(s["t0"], 3), round(s["t1"], 3)
    p.pop("cuts", None)
    (out_dir / f"{name}.reframe.json").write_text(json.dumps(p, separators=(",", ":"), default=float))
    print(f"{name}: reframe {len(p['shots'])} shots over {dur:.0f}s", flush=True)


if __name__ == "__main__":
    main()
