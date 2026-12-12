#!/usr/bin/env python3
"""Ingest one long-form video for Clip Studio: everything a fan needs is prepared up front, so cutting a clip is instant.

Usage:
  python3 ingest.py --name <slug> --out-dir <app public/material> (--url <link> | --file <path>) [--lang ro]

Steps (same tools as the clips we rendered by hand):
  download   yt-dlp, 1080p H.264/AAC (links) | normalise an upload to 1080p H.264 MP4, faststart
  audio      16 kHz mono WAV for Whisper
  transcribe mlx_whisper large-v3-turbo, word timestamps, --condition-on-previous-text False (no loops on music)
  words      <name>.words.json   [[word, start, end], ...]  (Romanian clitics glued)
  energy     <name>.energy.json  short-term loudness per 10 s
  reframe    <name>.reframe.json face-tracked 9:16 plan for the whole video (crop / pan / blur per shot)
  poster     <name>.jpg
Writes <name>-1080.mp4 next to them. Progress goes to stdout as JSON lines: {"step", "pct", "msg"}; the last line is
{"step": "done", "duration", "width", "height"} or {"step": "error", "msg"}.
Moments are picked afterwards by the app (lib/aiMoments.ts), which has the API key.
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))


def emit(step, pct=None, msg=None, **extra):
    print(json.dumps({"step": step, "pct": None if pct is None else round(pct, 3), "msg": msg, **extra}), flush=True)


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height:format=duration",
                          "-of", "json", str(path)], capture_output=True, text=True, check=True).stdout
    d = json.loads(out)
    v = next((s for s in d["streams"] if s["codec_type"] == "video"), None)
    a = next((s for s in d["streams"] if s["codec_type"] == "audio"), None)
    if not v:
        raise RuntimeError("no video stream in the file")
    return {"duration": float(d["format"]["duration"]), "width": v["width"], "height": v["height"],
            "vcodec": v["codec_name"], "acodec": a["codec_name"] if a else None}


def ffmpeg_progress(args, duration, step, lo, hi):
    """Runs ffmpeg with -progress and maps out_time to [lo, hi]."""
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-progress", "pipe:1", "-nostats", *args],
                         stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    for line in p.stdout:
        m = re.match(r"out_time_us=(\d+)", line)
        if m and duration:
            emit(step, lo + (hi - lo) * min(1.0, int(m.group(1)) / 1e6 / duration))
    err = p.stderr.read()
    if p.wait() != 0:
        raise RuntimeError(f"ffmpeg failed: {err[-400:]}")


def download(url, out):
    tmpl = str(out.with_suffix("")) + ".dl.%(ext)s"
    cmd = ["yt-dlp", "--js-runtimes", "node", "--newline", "--no-playlist", "-S", "vcodec:h264,res:1080,acodec:m4a",
           "-f", "bv*[height<=1080]+ba/b[height<=1080]/bv*+ba/b", "--merge-output-format", "mp4", "-o", tmpl, url]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    tail = []
    for line in p.stdout:
        tail = (tail + [line.strip()])[-8:]
        m = re.search(r"\[download\]\s+([\d.]+)%", line)
        if m:
            emit("download", float(m.group(1)) / 100 * 0.9)
    if p.wait() != 0:
        raise RuntimeError("download failed: " + " | ".join(tail[-3:]))
    got = sorted(out.parent.glob(out.with_suffix("").name + ".dl.*"))
    if not got:
        raise RuntimeError("download produced no file")
    return got[0]


def normalise(src, out, step="download"):
    """1080p (or smaller) H.264/AAC MP4 with faststart; copies the streams when they already fit."""
    info = probe(src)
    fits = info["vcodec"] == "h264" and info["acodec"] in ("aac", None) and max(info["width"], info["height"]) <= 1920
    if fits:
        emit(step, 0.95, "remux")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-c", "copy", "-movflags", "+faststart", str(out)], check=True)
    else:
        scale = "scale='if(gt(iw,ih),-2,1080)':'if(gt(iw,ih),1080,-2)'" if min(info["width"], info["height"]) > 1080 else "null"
        ffmpeg_progress(["-i", str(src), "-vf", scale, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
                         "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(out)], info["duration"], step, 0.0, 1.0)
    return probe(out)


def transcribe(wav, work, lang, duration):
    cmd = ["mlx_whisper", str(wav), "--model", "mlx-community/whisper-large-v3-turbo", "--word-timestamps", "True",
           "--condition-on-previous-text", "False", "--hallucination-silence-threshold", "2", "--output-format", "json",
           "--output-dir", str(work), "--output-name", "transcript", "--verbose", "False"]
    if lang:
        cmd += ["--language", lang]
    p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, bufsize=1)
    buf, last = "", -1.0
    while True:
        ch = p.stderr.read(256)
        if not ch:
            break
        buf = (buf + ch)[-2000:]
        m = re.findall(r"(\d+)%\|", buf)
        if m and int(m[-1]) != last:
            last = int(m[-1])
            emit("transcribe", last / 100)
    if p.wait() != 0:
        raise RuntimeError("transcription failed: " + buf[-300:])
    return json.loads((work / "transcript.json").read_text())


def words_of(whisper):
    out = []
    for seg in whisper["segments"]:
        for w in seg.get("words", []):
            t = w["word"].strip()
            if not t:
                continue
            if t.startswith("-") and out:  # Whisper splits Romanian clitics ("ți" + "-a")
                out[-1][0] += t
                out[-1][2] = round(w["end"], 2)
                continue
            out.append([t, round(w["start"], 2), round(w["end"], 2)])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--url")
    ap.add_argument("--file")
    ap.add_argument("--lang", default="")
    a = ap.parse_args()
    out_dir = Path(a.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    video = out_dir / f"{a.name}-1080.mp4"
    work = Path(tempfile.mkdtemp(prefix=f"ingest-{a.name}-"))
    try:
        emit("download", 0.0, "start")
        src = download(a.url, video) if a.url else Path(a.file)
        info = normalise(src, video)
        if src != video and src.exists() and (a.url or src.parent == out_dir):
            src.unlink()  # the downloaded / uploaded original; the normalised MP4 replaces it
        emit("download", 1.0, f"{info['width']}x{info['height']}, {info['duration']:.0f}s")

        emit("audio", 0.0)
        wav = work / "audio.wav"
        ffmpeg_progress(["-i", str(video), "-vn", "-ac", "1", "-ar", "16000", str(wav)], info["duration"], "audio", 0.0, 1.0)

        emit("transcribe", 0.0)
        whisper = transcribe(wav, work, a.lang, info["duration"])
        words = words_of(whisper)
        (out_dir / f"{a.name}.words.json").write_text(json.dumps(words, ensure_ascii=False, separators=(",", ":")))
        emit("words", 1.0, f"{len(words)} words, language {whisper.get('language', '?')}")

        from analyze import loudness
        emit("energy", 0.0)
        lufs = loudness(str(video), 10)
        (out_dir / f"{a.name}.energy.json").write_text(json.dumps({"window": 10, "lufs": {str(int(k)): round(v, 1) for k, v in lufs.items()}}))
        emit("energy", 1.0)

        from reframe import plan
        emit("reframe", 0.0)
        p = plan(str(video), 0.0, info["duration"], on_progress=lambda f: emit("reframe", f))
        for s in p["shots"]:
            s["t0"], s["t1"] = round(s["t0"], 3), round(s["t1"], 3)
        p.pop("cuts", None)
        (out_dir / f"{a.name}.reframe.json").write_text(json.dumps(p, separators=(",", ":"), default=float))
        emit("reframe", 1.0, f"{len(p['shots'])} shots")

        loud = max(lufs.items(), key=lambda kv: kv[1])[0] if lufs else info["duration"] * 0.3
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{min(float(loud) + 3, info['duration'] - 1):.2f}", "-i", str(video),
                        "-frames:v", "1", "-vf", "scale=-2:720", "-q:v", "3", str(out_dir / f"{a.name}.jpg")], check=True)
        emit("poster", 1.0)
        emit("done", 1.0, duration=round(info["duration"], 2), width=info["width"], height=info["height"])
    except Exception as e:  # noqa: BLE001
        emit("error", msg=str(e)[:500])
        sys.exit(1)
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
