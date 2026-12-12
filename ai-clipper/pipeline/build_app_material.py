#!/usr/bin/env python3
"""Build src/db/material.json for the design-lab app: the three long-form kits with the moments our pipeline picked.

Usage: python3 build_app_material.py <out material.json>
Moments come from the same files the clips were rendered from (moments.json, moments-antonia-nibiru.json,
moments-antonia-dabravo.json); labels and reasons are in Romanian for the fans and the artist's team.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from make_clips import words_in  # noqa: E402

RO = {  # id -> (label, why, kind) in Romanian; kind drives the badge in Clip Studio
    # music video
    "hook-intro": ("Intro: „Levitate”", "Începe direct cu hook-ul din titlu, de două ori; se recunoaște instant și se pune pe loop ușor.", "intro"),
    "love-me-loop": ("„Love me, kiss me” (loop de 7 s)", "Cea mai cântabilă replică din piesă; destul de scurtă pentru un trend sau un dans.", "loop"),
    "chorus-1": ("Refrenul: „Love me” → „Levitate”", "Pre-refrenul care intră în refren: partea cea mai puternică a piesei.", "chorus"),
    "verse-butterflies": ("Strofa 2: „Butterflies”", "Versuri bune pentru POV și edituri („I feel butterflies”).", "verse"),
    "final-chorus": ("Refrenul final", "Ultimul refren, la energie maximă, cu dansul de grup.", "chorus"),
    # concert
    "01-matame-chorus": ("„Matame, matame” (refren)", "Cel mai puternic moment din prima parte a show-ului; hook în spaniolă, bun pentru dans.", "chorus"),
    "02-stand-up-drop": ("„Stand up” → „Go ahead!” (drop)", "Build-up care explodează în drop; vârf de volum, publicul sare.", "hype"),
    "03-follow-me-down": ("„Follow me down” (refren)", "Refrenul cântat de două ori la rând; cel mai cântat de public.", "chorus"),
    "04-favela-sky": ("„La-la-la-bye, under favela sky”", "Hook scurt, repetabil, cântat cu publicul.", "chorus"),
    "05-body-go": ("„Make my body go, bing bing bong”", "Pauza de dans cu dansatorii; hook onomatopeic făcut pentru TikTok.", "chorus"),
    "06-body-go-finale": ("Finalul „bing bong” → „Hey! Hey!”", "Piesa se termină cu publicul scandând „Hey! Hey!”: descărcare de energie.", "hype"),
    "07-dependent-de-tine": ("„Dependent de tine” (refren în română)", "Refren în română, în cel mai zgomotos bloc al concertului.", "chorus"),
    "08-premiere-did-she-just-say": ("Premieră: „prima dată când cântăm piesa asta”", "Piesă nouă cântată live în premieră; moment exclusiv, nu există altundeva.", "exclusive"),
    "09-outro-i-am-antonia": ("Final: „I am Antonia!”", "Antonia mulțumește publicului și echipei; momentul de final.", "outro"),
}

KITS = [
    {"title": "Levitate, videoclipul oficial", "kind": "song", "name": "levitate", "dur": 134,
     "words": "X60I9C0zTK0.words.json", "moments": "moments.json", "global_fix": {"lay": "let", "Lay": "Let"},
     "captions": ["Piesa asta nu mai iese din cap", "Videoclipul ăsta mă dă gata", "Cântă cu mine #AntoniaLevitate"]},
    {"title": "DA BRAVO! Podcast #82 cu Antonia", "kind": "podcast", "name": "dabravo-82", "dur": 3603,
     "words": "g_TOuKsXbRs.words.json", "moments": "moments-antonia-dabravo.json", "global_fix": {},
     "captions": ["Antonia fără filtre la DA BRAVO", "Partea asta din podcast 😂", "Nu știam asta despre Antonia #AntoniaLevitate"]},
    {"title": "Antonia LIVE la Galaxia · NIBIRU 2026", "kind": "concert", "name": "galaxia", "dur": 2324,
     "words": "JuPk9VTSpcU.words.json", "moments": "moments-antonia-nibiru.json", "global_fix": {},
     "captions": ["Antonia live la Galaxia 🔥", "Cine mai era în primul rând?", "Seara asta a fost a noastră #AntoniaLevitate"]},
]


def short_line(words, max_chars=46):
    line = ""
    for w in words:
        if len(line) + len(w) + 1 > max_chars:
            return line.rstrip(",;:.!?") + "…"
        line = f"{line} {w}".strip()
    return line


def main():
    out = []
    for k in KITS:
        whisper = json.load(open(HERE / k["words"]))
        moments = json.load(open(HERE / k["moments"]))["moments"]
        rows = []
        for m in sorted(moments, key=lambda m: m["start"]):
            fix = {**k["global_fix"], **(m.get("fix") or {})}
            ws = [w["w"] for w in words_in(whisper, m["start"], m["end"], fix)]
            label, why, kind = RO.get(m["id"], (m["label"], m.get("why", ""), m.get("kind", "quote")))
            rows.append({"start": round(m["start"], 2), "end": round(m["end"], 2), "label": label,
                         "lyric": short_line(ws), "kind": kind, "why": why, "score": m.get("score")})
        out.append({"title": k["title"], "kind": k["kind"], "file": f"{k['name']}-1080", "assets": f"/material/{k['name']}",
                    "dur": k["dur"], "captions": k["captions"], "moments": rows})
        print(f"{k['name']}: {len(rows)} moments")
    Path(sys.argv[1]).write_text(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
