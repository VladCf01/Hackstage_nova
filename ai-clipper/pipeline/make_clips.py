#!/usr/bin/env python3
"""Cut vertical 720x1280 clips with burnt-in karaoke captions.

Usage:
  python3 make_clips.py <video.mp4> <whisper.json> <moments.json> <out_dir> [--layout crop|blur|track] [--audio separate_audio.m4a]

whisper.json = output of `mlx_whisper ... --word-timestamps True --output-format json`
moments.json = {"source": {...}, "moments": [{"id","start","end",...,"layout"?, "fix"?: {"misheard": "correct"}}]}
--layout track = face-tracked crop per camera shot, blur on wide shots (pipeline/reframe.py; podcasts/interviews)
"""
import json
import subprocess
import sys
from pathlib import Path

W, H = 720, 1280
FONT = "Helvetica Neue"
MAX_WORDS_PER_LINE = 3


def ts(t):
    t = max(t, 0)
    h, r = divmod(t, 3600)
    m, s = divmod(r, 60)
    return f"{int(h)}:{int(m):02d}:{s:05.2f}"


def words_in(whisper, start, end, fix=None):
    """Words whose midpoint is inside [start, end], times relative to start.
    Romanian clitics that Whisper splits off ("ți" + "-a") are glued back ("ți-a").
    fix = {"misheard": "correct"} applied per word (case-insensitive, punctuation kept; "" drops the word)."""
    fix = {k.lower(): v for k, v in (fix or {}).items()}
    out = []
    for seg in whisper["segments"]:
        for w in seg.get("words", []):
            txt = w["word"].strip()
            if not txt or not start <= (w["start"] + w["end"]) / 2 <= end:
                continue
            item = {"w": txt, "s": max(w["start"], start) - start, "e": min(w["end"], end) - start}
            if txt.startswith("-") and out:
                out[-1]["w"] += txt
                out[-1]["e"] = item["e"]
            else:
                out.append(item)
    for item in out:                                 # corrections run after clitics are glued ("pe-am")
        core = item["w"].strip(",.!?;:…")
        if core.lower() in fix:
            item["w"] = item["w"].replace(core, fix[core.lower()]) if fix[core.lower()] else ""
    return [w for w in out if w["w"]]                # "" in fix = drop the word


def chunk(words):
    """Group words into short caption lines; break on long gaps."""
    lines, cur = [], []
    for w in words:
        if cur and (len(cur) >= MAX_WORDS_PER_LINE or w["s"] - cur[-1]["e"] > 0.6):
            lines.append(cur)
            cur = []
        cur.append(w)
    if cur:
        lines.append(cur)
    return lines


def build_ass(words):
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,{FONT},62,&H0000E5FF,&H00FFFFFF,&H00000000,&H64000000,1,0,0,0,100,100,0,0,1,5,2,2,50,50,330,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    lines = chunk(words)
    for i, line in enumerate(lines):
        start, end = line[0]["s"], line[-1]["e"] + 0.25
        if i + 1 < len(lines):                      # never overlap the next line (libass would stack them)
            end = min(end, lines[i + 1][0]["s"] - 0.02)
        parts, t = [], start
        for w in line:
            gap = w["s"] - t
            if gap > 0.01:
                parts.append(f"{{\\k{int(gap * 100)}}}")
            parts.append(f"{{\\kf{max(int((w['e'] - w['s']) * 100), 1)}}}{w['w'].upper()} ")
            t = w["e"]
        ev.append(f"Dialogue: 0,{ts(start)},{ts(end)},Cap,,0,0,0,,{''.join(parts).strip()}")
    return head + "\n".join(ev) + "\n"


def render(video, ass_path, start, end, out, layout, audio=None):
    if layout == "track":
        from reframe import plan, filter as track_filter
        p = plan(video, start, end)
        print("  shots:", ", ".join(f"{s['t0']:.1f}-{s['t1']:.1f} {s['mode']}{'@' + str(s['cx']) if 'cx' in s else ''}"
                                   for s in p["shots"]))
        vf = track_filter(p, ass_path)
    elif layout == "blur":
        vf = (f"split[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=20:2[bg];"
              f"[b]scale={W}:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,ass={ass_path}")
    else:
        vf = f"scale=-2:{H},crop={W}:{H},ass={ass_path}"
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-ss", f"{start:.3f}", "-i", str(video),
        *(["-ss", f"{start:.3f}", "-i", str(audio), "-map", "0:v", "-map", "1:a"] if audio else []),
        "-t", f"{end - start:.3f}",
        *(["-filter_complex", vf, "-map", "[v]", *([] if audio else ["-map", "0:a"])] if layout == "track"
          else ["-filter_complex" if layout == "blur" else "-vf", vf]),
        "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30",
        "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(out)], check=True)


def main():
    video, wj, mj, out_dir = map(Path, sys.argv[1:5])
    layout = sys.argv[sys.argv.index("--layout") + 1] if "--layout" in sys.argv else "crop"
    audio = Path(sys.argv[sys.argv.index("--audio") + 1]) if "--audio" in sys.argv else None
    whisper, moments = json.loads(wj.read_text()), json.loads(mj.read_text())
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest = []
    for m in moments["moments"]:
        dur = m["end"] - m["start"]
        assert 7 <= dur <= 60, f"{m['id']}: {dur:.1f}s outside 7-60s"
        ass = out_dir / f"{m['id']}.ass"
        ass.write_text(build_ass(words_in(whisper, m["start"], m["end"], m.get("fix"))))
        mp4 = out_dir / f"{m['id']}.mp4"
        render(video, ass, m["start"], m["end"], mp4, m.get("layout", layout), audio)
        manifest.append({**m, "file": mp4.name, "captions": ass.name, "width": W, "height": H})
        print(f"ok {mp4.name} {dur:.1f}s")
    (out_dir / "manifest.json").write_text(json.dumps({"source": moments["source"], "clips": manifest}, indent=2))


if __name__ == "__main__":
    main()
