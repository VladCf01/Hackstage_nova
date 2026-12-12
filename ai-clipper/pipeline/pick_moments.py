#!/usr/bin/env python3
"""Step 3, automated: pick clip moments from a Whisper transcript with the Claude API.

Usage:
  python3 pick_moments.py <whisper.json> <out moments.json> --type podcast|concert|music_video
      [--title "..."] [--artist "..."] [--youtube-id ID] [--duration 3603]
      [--media video.mp4]   # adds a loudness (LUFS) column: hype signal for concerts/music
      [--n 8] [--model claude-sonnet-5-5] [--effort high] [--lang ro]

Needs ANTHROPIC_API_KEY (or an `ant auth login` profile).

The model sees numbered transcript segments and returns segment ranges + label/why/score and any
misheard words it is sure about. The script snaps each range to word timestamps (never pulls in a
neighbouring word), enforces 7-60 s and writes the moments file that make_clips.py renders.
"""
import argparse
import json
import re
import sys

import anthropic

KINDS = ["quote", "story", "reaction", "chorus", "hype", "exclusive", "loop", "outro"]

RUBRIC = """You pick moments from a long video that fans will cut into vertical clips (TikTok / Reels / Shorts).

Rubric by video type:
- music_video / concert: chorus or hook (lines that repeat, song title in the lyrics) = very high;
  hype (loudest windows, "Hey!", "Go!", a drop after a build-up) = very high; exclusive moments
  (premiere, guest on stage, artist talking to the crowd) = highest, they exist nowhere else; a chorus
  in Romanian = bonus; one short chantable loop (7-10 s) per top song; at most one outro / thank-you.
- podcast / interview: quotable lines. A strong statement, a story with a punchline, a surprising or
  vulnerable confession, a funny reaction. 20-45 s. Laughter is a good signal; loudness matters less.
  The clip must make sense on its own, without the question before it, and should feature the guest
  artist (the person fans follow), not the host.

Hard rules:
- Each moment is a contiguous range of segments, 7-50 s long (podcasts ideally 20-45 s, songs 15-30 s).
  Never longer than 50 s: anything over 60 s gets cut off mid-sentence.
- Start at the beginning of a sentence; end after the last word of a sentence. Don't open on filler,
  an unfinished word, or a line that sounds bad out of context.
- Don't invent song titles. If unsure, label by the lyric or the quote itself.
- Avoid covers of other artists' songs (rights).
- Moments must not overlap. Spread them across the whole video, not just the beginning.
- `label`: short title for the moment, in the video's language. `why`: one sentence for the artist's
  team. `score`: 0-1, how well it will perform as a short clip.
- Segments are Whisper chunks and often start or end mid-sentence: use `first_words` / `last_words`
  to cut at the real sentence boundary inside the first / last segment.
- `fixes`: single words (wrong -> right, one word each), only words the transcription clearly misheard inside your chosen ranges, when the correct
  word is unambiguous from context (Whisper mistakes, missing diacritics). Leave empty when unsure.
"""

SCHEMA = {
    "type": "object",
    "properties": {
        "moments": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "slug": {"type": "string", "description": "short kebab-case id, ascii, e.g. femeie-independenta"},
                    "label": {"type": "string"},
                    "start_seg": {"type": "integer"},
                    "end_seg": {"type": "integer"},
                    "first_words": {"type": "string", "description": "the clip's first 2-4 words, copied exactly from start_seg (lets the clip start mid-segment, at the sentence start)"},
                    "last_words": {"type": "string", "description": "the clip's last 2-4 words, copied exactly from end_seg (lets it end mid-segment, at the sentence end)"},
                    "kind": {"type": "string", "enum": KINDS},
                    "why": {"type": "string"},
                    "score": {"type": "number"},
                    "fixes": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {"wrong": {"type": "string"}, "right": {"type": "string"}},
                            "required": ["wrong", "right"],
                            "additionalProperties": False,
                        },
                    },
                },
                "required": ["slug", "label", "start_seg", "end_seg", "first_words", "last_words", "kind", "why", "score", "fixes"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["moments"],
    "additionalProperties": False,
}

PRICES = {  # USD per million tokens (input, output), first-party API
    "claude-sonnet-5-5": (2.0, 10.0),
    "claude-opus-5-5": (4.0, 20.0),
    "claude-haiku-5-5": (0.10, 0.50),
}


def mmss(t):
    return f"{int(t // 60):02d}:{t % 60:04.1f}"


def sheet(segs, energy=None):
    lines = []
    for i, s in enumerate(segs):
        e = ""
        if energy is not None:
            e = f"\t{energy.get(int(s['start'] // 10) * 10, float('nan')):.0f}LUFS"
        lines.append(f"{i}\t{mmss(s['start'])}-{mmss(s['end'])}{e}\t{s['text'].strip()}")
    return "\n".join(lines)


def _norm(t):
    return re.sub(r"[^\w]", "", t.lower())


def _find(ws, phrase, last=False):
    """Index in ws where the word sequence `phrase` starts (first match) or ends (last match)."""
    p = [_norm(x) for x in phrase.split() if _norm(x)]
    if not p:
        return None
    nw = [_norm(w["word"]) for w in ws]
    hits = [i for i in range(len(nw) - len(p) + 1) if nw[i:i + len(p)] == p]
    if not hits:
        return None
    return hits[-1] + len(p) - 1 if last else hits[0]


def snap(segs, all_words, a, b, first_words="", last_words=""):
    """Start/end in seconds for segments a..b: pad up to 0.2 s before / 0.4 s after, never into a neighbour word.
    first_words / last_words move the cut inside the first / last segment to the real sentence boundary."""
    ws = [w for s in segs[a:b + 1] for w in s.get("words", []) if w["word"].strip()]
    if not ws:
        return None
    n_first = len([w for w in segs[a].get("words", []) if w["word"].strip()])
    n_last = len([w for w in segs[b].get("words", []) if w["word"].strip()])
    i = _find(ws[:n_first], first_words)
    j = _find(ws[len(ws) - n_last:], last_words, last=True)
    lo = i or 0
    hi = (len(ws) - n_last + j) if j is not None else len(ws) - 1
    if hi > lo:
        ws = ws[lo:hi + 1]
    fw, lw = ws[0], ws[-1]
    i0 = next(i for i, w in enumerate(all_words) if w is fw)
    i1 = next(i for i, w in enumerate(all_words) if w is lw)
    mid = lambda w: (w["start"] + w["end"]) / 2
    st = max(fw["start"] - 0.2, mid(all_words[i0 - 1]) + 0.02 if i0 else 0.0)
    en = min(lw["end"] + 0.4, mid(all_words[i1 + 1]) - 0.02 if i1 + 1 < len(all_words) else lw["end"] + 0.4)
    if en - st > 60:  # too long: end at the last sentence end that fits, else the last word that fits
        fits = [w for w in ws if w["end"] + 0.4 - st <= 60]
        ends = [w for w in fits if w["word"].strip()[-1:] in ".?!…"]
        last = (ends or fits or [None])[-1]
        if last is None:
            return None
        en = last["end"] + 0.4
    return round(max(st, 0.0), 2), round(en, 2)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("whisper")
    ap.add_argument("out")
    ap.add_argument("--type", required=True, choices=["podcast", "concert", "music_video"])
    ap.add_argument("--title", default="")
    ap.add_argument("--artist", default="")
    ap.add_argument("--youtube-id", default="")
    ap.add_argument("--duration", type=float)
    ap.add_argument("--media", help="video/audio file: adds per-10s loudness to the sheet")
    ap.add_argument("--n", type=int, help="how many moments (default: by length)")
    ap.add_argument("--model", default="claude-sonnet-5-5")
    ap.add_argument("--effort", default="high", choices=["low", "medium", "high", "xhigh", "max"])
    ap.add_argument("--lang", default="ro")
    a = ap.parse_args()

    whisper = json.load(open(a.whisper))
    segs = [s for s in whisper["segments"] if s["text"].strip() and not re.fullmatch(r"[\d. ]+", s["text"].strip())]
    all_words = [w for s in segs for w in s.get("words", []) if w["word"].strip()]
    duration = a.duration or (segs[-1]["end"] if segs else 0)
    per = {"podcast": 7.5, "concert": 4.5}            # minutes of video per clip (playbook: 40 min concert -> 8-10)
    n = a.n or (4 if a.type == "music_video" else max(3, min(12, round(duration / 60 / per[a.type]))))
    energy = None
    if a.media:
        sys.path.insert(0, __import__("os").path.dirname(__file__))
        from analyze import loudness
        energy = loudness(a.media, 10)

    prompt = (f"Video: {a.title or '(untitled)'} | artist: {a.artist or '?'} | type: {a.type} | "
              f"duration: {mmss(duration)} | language: {a.lang}\n"
              f"Pick the {n} best moments. Transcript segments (index, time, "
              f"{'loudness, ' if energy else ''}text):\n\n{sheet(segs, energy)}")
    client = anthropic.Anthropic()
    r = client.beta.messages.create(
        model=a.model,
        max_tokens=16000,
        system=RUBRIC,
        messages=[{"role": "user", "content": prompt}],
        output_config={"effort": a.effort, "format": {"type": "json_schema", "schema": SCHEMA}},
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
    )
    if r.stop_reason == "refusal":
        sys.exit(f"model refused: {getattr(r.stop_details, 'category', None)}")
    if r.stop_reason == "max_tokens":
        sys.exit("output cut off at max_tokens; retry with fewer moments (--n)")
    picked = json.loads(next(b.text for b in r.content if b.type == "text"))["moments"]

    moments, used = [], []
    for m in sorted(picked, key=lambda m: m["start_seg"]):
        s0, s1 = max(0, m["start_seg"]), min(len(segs) - 1, m["end_seg"])
        if s1 < s0 or any(not (s1 < u0 or s0 > u1) for u0, u1 in used):
            print(f"skip {m['slug']}: bad or overlapping range {s0}-{s1}", file=sys.stderr)
            continue
        t = snap(segs, all_words, s0, s1, m["first_words"], m["last_words"])
        if not t or t[1] - t[0] < 7:
            print(f"skip {m['slug']}: shorter than 7 s", file=sys.stderr)
            continue
        used.append((s0, s1))
        mo = {"label": m["label"], "start": t[0], "end": t[1], "kind": m["kind"], "why": m["why"],
              "score": round(min(max(m["score"], 0), 1), 2)}
        if a.type == "podcast":
            mo["layout"] = "track"
        fix = {}
        for f in m["fixes"]:      # the model sometimes returns phrases: keep only the words that differ
            wr, rt = f["wrong"].split(), f["right"].split()
            if len(wr) == len(rt):
                for x, y in zip(wr, rt):
                    x, y = x.strip(",.!?;:…"), y.strip(",.!?;:…")
                    if x and y and x != y:
                        fix[x] = y
        if fix:
            mo["fix"] = fix
        moments.append((m["slug"], mo))
    out = [{"id": f"{i:02d}-{re.sub(r'[^a-z0-9-]', '', slug.lower())[:40]}", **mo}
           for i, (slug, mo) in enumerate(moments, 1)]

    source = {"youtube_id": a.youtube_id, "title": a.title, "artist": a.artist, "type": a.type,
              "duration_s": round(duration), "method": f"Whisper word timestamps; moments picked by {r.model} "
              f"(pick_moments.py, effort {a.effort}), snapped to word boundaries", "rights": "demo only"}
    json.dump({"source": source, "moments": out}, open(a.out, "w"), indent=2, ensure_ascii=False)

    u = r.usage
    pin, pout = PRICES.get(r.model, (0, 0))
    cost = (u.input_tokens * pin + u.output_tokens * pout) / 1e6
    for m in out:
        print(f"{m['id']:34s} {m['start']:8.2f}-{m['end']:8.2f} {m['end'] - m['start']:5.1f}s {m['score']:.2f}  {m['label']}")
    print(f"\n{len(out)} moments -> {a.out} | {r.model} | {u.input_tokens} in / {u.output_tokens} out tokens"
          f"{f' | ~${cost:.3f}' if pin else ''}")


if __name__ == "__main__":
    main()
