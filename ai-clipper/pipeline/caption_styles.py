#!/usr/bin/env python3
"""Render one moment in several caption styles (same cut, different captions).

Usage:
  python3 caption_styles.py <video.mp4> <whisper.json> <moments.json> <moment_id> <out_dir>
      [--layout crop|blur] [--drop-words "The,cover"] [--hook "TEXT FOR POV STYLE"]
      [--header "ARTIST · LIVE"] [--styles 01,02,07]  (default: all)

Styles:
  01-karaoke   yellow karaoke fill, 3 words/line, lower third (default pipeline look)
  02-pop       one word at a time, big, centered, scale-in pop (Hormozi/TikTok style)
  03-highlight full line on dark box, active word turns green and grows
  04-minimal   small lowercase white line, soft fade, no karaoke ("aesthetic" edits)
  05-editorial serif italic lyric line + small spaced header at the top
  06-pov-hook  static white-box hook text at top (fan POV) + small karaoke at the bottom
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from make_clips import W, H, ts, words_in, render  # noqa: E402

HEAD = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
"""
EV = "\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"

# ASS colours are &HAABBGGRR
YELLOW, WHITE, BLACK, GREEN = "&H0000E5FF", "&H00FFFFFF", "&H00000000", "&H0066FF33"


def lines(words, n, gap=0.6):
    out, cur = [], []
    for w in words:
        if cur and (len(cur) >= n or w["s"] - cur[-1]["e"] > gap):
            out.append(cur)
            cur = []
        cur.append(w)
    return out + ([cur] if cur else [])


def ends(ls, pad=0.25):
    """End time per line, clamped so a line never overlaps the next one (overlaps make libass stack/garble)."""
    return [min(l[-1]["e"] + pad, ls[i + 1][0]["s"] - 0.02) if i + 1 < len(ls) else l[-1]["e"] + pad
            for i, l in enumerate(ls)]


def karaoke_text(line, upper=True):
    parts, t = [], line[0]["s"]
    for w in line:
        if w["s"] - t > 0.01:
            parts.append(f"{{\\k{int((w['s'] - t) * 100)}}}")
        txt = w["w"].upper() if upper else w["w"]
        parts.append(f"{{\\kf{max(int((w['e'] - w['s']) * 100), 1)}}}{txt} ")
        t = w["e"]
    return "".join(parts).strip()


def dlg(style, s, e, text, layer=0):
    return f"Dialogue: {layer},{ts(s)},{ts(e)},{style},,0,0,0,,{text}"


def s_karaoke(words, **_):
    st = f"Style: Cap,Helvetica Neue,62,{YELLOW},{WHITE},{BLACK},&H64000000,1,0,0,0,100,100,0,0,1,5,2,2,50,50,330,1\n"
    ev = [dlg("Cap", l[0]["s"], l[-1]["e"] + 0.25, karaoke_text(l)) for l in lines(words, 3)]
    return HEAD + st + EV + "\n".join(ev)


def s_pop(words, **_):
    st = f"Style: Pop,Helvetica Neue,104,{WHITE},{WHITE},{BLACK},&H80000000,1,0,0,0,100,100,0,0,1,7,3,5,40,40,0,1\n"
    ev = []
    for i, w in enumerate(words):
        nxt = words[i + 1]["s"] if i + 1 < len(words) else w["e"] + 0.4
        end = min(max(w["e"], w["s"] + 0.18), nxt) if nxt - w["e"] < 0.6 else w["e"] + 0.3
        col = f"\\c{YELLOW}" if len(w["w"].strip(",.!?")) >= 5 else ""
        anim = "{\\fscx60\\fscy60\\t(0,90,\\fscx108\\fscy108)\\t(90,160,\\fscx100\\fscy100)" + col + "}"
        ev.append(dlg("Pop", w["s"], end, anim + w["w"].upper().strip(",.")))
    return HEAD + st + EV + "\n".join(ev)


def s_highlight(words, **_):
    st = f"Style: Box,Helvetica Neue,58,{WHITE},{WHITE},&H96000000,&H96000000,1,0,0,0,100,100,0,0,3,14,0,2,60,60,300,1\n"
    ev = []
    for l in lines(words, 4):
        for i, w in enumerate(l):
            s = l[0]["s"] if i == 0 else w["s"]
            e = l[i + 1]["s"] if i + 1 < len(l) else l[-1]["e"] + 0.25
            txt = " ".join(
                (f"{{\\c{GREEN}\\fscx112\\fscy112}}{x['w'].upper()}{{\\c{WHITE}\\fscx100\\fscy100}}" if j == i
                 else x["w"].upper()) for j, x in enumerate(l))
            ev.append(dlg("Box", s, e, txt))
    return HEAD + st + EV + "\n".join(ev)


def s_minimal(words, **_):
    st = f"Style: Min,Helvetica Neue,44,{WHITE},{WHITE},{BLACK},&H80000000,0,0,0,0,100,100,1,0,1,0,2,2,80,80,170,1\n"
    ev = [dlg("Min", l[0]["s"], l[-1]["e"] + 0.35, "{\\fad(150,150)}" + " ".join(w["w"].lower() for w in l))
          for l in lines(words, 6, gap=0.8)]
    return HEAD + st + EV + "\n".join(ev)


def s_editorial(words, header="", dur=0, **_):
    st = (f"Style: Lyr,Georgia,56,{WHITE},{WHITE},&H50000000,&H50000000,0,1,0,0,100,100,0,0,1,4,2,5,70,70,0,1\n"
          f"Style: Hdr,Helvetica Neue,26,{WHITE},{WHITE},&H60000000,&H00000000,1,0,0,0,100,100,6,0,1,2,0,8,40,40,150,1\n")
    ev = [dlg("Hdr", 0, dur, "{\\fad(300,300)}" + header.upper(), 1)] if header else []
    ev += [dlg("Lyr", l[0]["s"], l[-1]["e"] + 0.3,
               "{\\pos(360,820)\\fad(180,180)\\blur3}" + " ".join(w["w"] for w in l).capitalize())
           for l in lines(words, 4, gap=0.8)]
    return HEAD + st + EV + "\n".join(ev)


def s_pov(words, hook="", dur=0, **_):
    st = (f"Style: Hook,Helvetica Neue,50,{BLACK},{BLACK},{WHITE},{WHITE},1,0,0,0,100,100,0,0,3,16,0,8,70,70,190,1\n"
          f"Style: Sub,Helvetica Neue,46,{YELLOW},{WHITE},{BLACK},&H64000000,1,0,0,0,100,100,0,0,1,4,1,2,60,60,200,1\n")
    ev = [dlg("Hook", 0, dur, hook, 1)] if hook else []
    ev += [dlg("Sub", l[0]["s"], l[-1]["e"] + 0.25, karaoke_text(l)) for l in lines(words, 3)]
    return HEAD + st + EV + "\n".join(ev)


CYAN = "&H00FFE500"  # electric cyan RGB(0,229,255); pink vanished on the pink stage lights


def s_typewriter(words, **_):
    """Words appear one by one; layout stays fixed (unrevealed words are transparent)."""
    st = f"Style: Tw,Helvetica Neue,60,{WHITE},{WHITE},{BLACK},&H64000000,1,0,0,0,100,100,0,0,1,5,2,2,50,50,330,1\n"
    ev = []
    ls = lines(words, 4)
    for l, le in zip(ls, ends(ls, 0.3)):
        for i, w in enumerate(l):
            e = l[i + 1]["s"] if i + 1 < len(l) else le
            txt = " ".join(x["w"].upper() if j <= i else "{\\alpha&HFF&}" + x["w"].upper() + "{\\alpha&H00&}"
                           for j, x in enumerate(l))
            ev.append(dlg("Tw", w["s"] if i else l[0]["s"], e, txt))
    return HEAD + st + EV + "\n".join(ev)


def s_neon(words, **_):
    """Cyan neon glow: blurred thick cyan outline under a crisp white core."""
    st = (f"Style: Glow,Helvetica Neue,70,{WHITE},{WHITE},{CYAN},&H00000000,1,0,0,0,100,100,2,0,1,10,0,5,40,40,0,1\n"
          f"Style: Core,Helvetica Neue,70,{WHITE},{WHITE},{CYAN},&H00000000,1,0,0,0,100,100,2,0,1,2,0,5,40,40,0,1\n")
    ev = []
    ls = lines(words, 3)
    for l, e in zip(ls, ends(ls)):
        txt = " ".join(w["w"].upper() for w in l)
        s = l[0]["s"]
        ev.append(dlg("Glow", s, e, "{\\pos(360,900)\\blur12\\fad(60,120)}" + txt, 0))
        ev.append(dlg("Core", s, e, "{\\pos(360,900)\\blur1\\fad(60,120)}" + txt, 1))
    return HEAD + st + EV + "\n".join(ev)


def s_stack(words, **_):
    """Kinetic stack: first word huge on top, the rest smaller in yellow below."""
    st = f"Style: Stk,Helvetica Neue,60,{WHITE},{WHITE},{BLACK},&H80000000,1,0,0,0,100,100,0,0,1,6,3,5,40,40,0,1\n"
    ev = []
    ls = lines(words, 4)
    for l, le in zip(ls, ends(ls)):
        big, rest = l[0]["w"].upper(), " ".join(w["w"].upper() for w in l[1:])
        txt = ("{\\pos(360,860)\\fscx70\\fscy70\\t(0,100,\\fscx100\\fscy100)}"
               f"{{\\fs124}}{big}" + (f"\\N{{\\fs58\\c{YELLOW}}}{rest}" if rest else ""))
        ev.append(dlg("Stk", l[0]["s"], le, txt))
    return HEAD + st + EV + "\n".join(ev)


def s_cinematic(words, header="", dur=0, **_):
    """Film look: black letterbox bars, small spaced title on top bar, subtitles in bottom bar."""
    st = (f"Style: Bar,Helvetica Neue,10,{BLACK},{BLACK},{BLACK},{BLACK},0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1\n"
          f"Style: Ttl,Helvetica Neue,24,{WHITE},{WHITE},{BLACK},{BLACK},1,0,0,0,100,100,8,0,1,0,0,8,40,40,90,1\n"
          f"Style: Fsub,Helvetica Neue,36,{WHITE},{WHITE},{BLACK},{BLACK},0,0,0,0,100,100,1,0,1,0,0,2,60,60,85,1\n")
    ev = [dlg("Bar", 0, dur, "{\\pos(0,0)\\p1}m 0 0 l 720 0 720 210 0 210{\\p0}", 0),
          dlg("Bar", 0, dur, "{\\pos(0,1070)\\p1}m 0 0 l 720 0 720 210 0 210{\\p0}", 0)]
    if header:
        ev.append(dlg("Ttl", 0, dur, "{\\fad(400,400)}" + header.upper(), 1))
    ev += [dlg("Fsub", l[0]["s"], l[-1]["e"] + 0.3, "{\\fad(120,120)}" + " ".join(w["w"] for w in l).capitalize(), 1)
           for l in lines(words, 6, gap=0.8)]
    return HEAD + st + EV + "\n".join(ev)


def s_outline(words, **_):
    """Hollow outline: one huge word at a time, transparent fill, white stroke."""
    st = f"Style: Hol,Helvetica Neue,150,&HFF FFFFFF,&HFFFFFFFF,{WHITE},&H00000000,1,0,0,0,100,100,0,0,1,4,0,5,30,30,0,1\n".replace("&HFF FFFFFF", "&HFFFFFFFF")
    ev = []
    for i, w in enumerate(words):
        nxt = words[i + 1]["s"] if i + 1 < len(words) else w["e"] + 0.4
        end = min(max(w["e"], w["s"] + 0.18), nxt) if nxt - w["e"] < 0.6 else w["e"] + 0.3
        txt = w["w"].upper().strip(",.")
        fs = 150 if len(txt) <= 5 else max(80, int(150 * 5 / len(txt)))
        ev.append(dlg("Hol", w["s"], end,
                      f"{{\\pos(360,760)\\fs{fs}\\fscx85\\fscy85\\t(0,120,\\fscx100\\fscy100)}}{txt}"))
    return HEAD + st + EV + "\n".join(ev)


def word_end(words, i):
    w = words[i]
    nxt = words[i + 1]["s"] if i + 1 < len(words) else w["e"] + 0.4
    return min(max(w["e"], w["s"] + 0.18), nxt) if nxt - w["e"] < 0.6 else w["e"] + 0.3


def fit(txt, base=150, chars=5, lo=80):
    return base if len(txt) <= chars else max(lo, int(base * chars / len(txt)))


def s_outline_fill(words, **_):
    """Hollow word that fills solid white while it is sung (karaoke fill inside the stroke)."""
    st = f"Style: Olf,Helvetica Neue,150,{WHITE},&HFFFFFFFF,{WHITE},&H00000000,1,0,0,0,100,100,0,0,1,4,0,5,30,30,0,1\n"
    ev = []
    for i, w in enumerate(words):
        txt = w["w"].upper().strip(",.")
        k = max(int((w["e"] - w["s"]) * 100), 8)
        ev.append(dlg("Olf", w["s"], word_end(words, i),
                      f"{{\\pos(360,760)\\fs{fit(txt)}\\kf{k}}}{txt}"))
    return HEAD + st + EV + "\n".join(ev)


def s_typewriter_mono(words, **_):
    """Real typewriter: monospace, words typed in, blinking cursor after the last typed word."""
    st = f"Style: Mono,Courier New,52,{WHITE},{WHITE},{BLACK},&H80000000,1,0,0,0,100,100,0,0,1,4,1,2,50,50,330,1\n"
    ev = []
    ls = lines(words, 4)
    for l, le in zip(ls, ends(ls, 0.5)):
        for i, w in enumerate(l):
            s = w["s"] if i else l[0]["s"]
            e = l[i + 1]["s"] if i + 1 < len(l) else le
            shown = " ".join(x["w"].lower() for x in l[:i + 1])
            hidden = " ".join(x["w"].lower() for x in l[i + 1:])
            # cursor blinks every 0.25 s; hidden words stay transparent so layout never jumps
            cur = "{\\t(0,1,\\alpha&H00&)\\t(250,251,\\alpha&HFF&)\\t(500,501,\\alpha&H00&)\\t(750,751,\\alpha&HFF&)}▌"
            tail = ("{\\alpha&HFF&} " + hidden) if hidden else ""
            ev.append(dlg("Mono", s, e, shown + cur + tail))
    return HEAD + st + EV + "\n".join(ev)


def s_outline_typed(words, **_):
    """Combo: current word huge and hollow on top, the full line typed in small below it."""
    st = (f"Style: Hol,Helvetica Neue,140,&HFFFFFFFF,&HFFFFFFFF,{WHITE},&H00000000,1,0,0,0,100,100,0,0,1,4,0,5,30,30,0,1\n"
          f"Style: Tw,Helvetica Neue,44,{WHITE},{WHITE},{BLACK},&H64000000,1,0,0,0,100,100,1,0,1,4,1,5,50,50,0,1\n")
    ev = []
    for i, w in enumerate(words):
        txt = w["w"].upper().strip(",.")
        ev.append(dlg("Hol", w["s"], word_end(words, i),
                      f"{{\\pos(360,700)\\fs{fit(txt, 140)}\\fscx85\\fscy85\\t(0,120,\\fscx100\\fscy100)}}{txt}", 1))
    ls = lines(words, 4)
    for l, le in zip(ls, ends(ls, 0.3)):
        for i, w in enumerate(l):
            e = l[i + 1]["s"] if i + 1 < len(l) else le
            t = " ".join(x["w"].upper() if j <= i else "{\\alpha&HFF&}" + x["w"].upper() + "{\\alpha&H00&}"
                         for j, x in enumerate(l))
            ev.append(dlg("Tw", w["s"] if i else l[0]["s"], e, "{\\pos(360,860)}" + t))
    return HEAD + st + EV + "\n".join(ev)


def s_typewriter_soft(words, **_):
    """Elegant typewriter: lowercase serif italic, each word fades up into place."""
    st = f"Style: Soft,Georgia,58,{WHITE},{WHITE},&H50000000,&H50000000,0,1,0,0,100,100,0,0,1,3,2,5,60,60,0,1\n"
    ev = []
    ls = lines(words, 4, gap=0.8)
    for l, le in zip(ls, ends(ls, 0.4)):
        for i, w in enumerate(l):
            s = w["s"] if i else l[0]["s"]
            e = l[i + 1]["s"] if i + 1 < len(l) else le
            parts = []
            for j, x in enumerate(l):
                if j < i:
                    parts.append(x["w"].lower())
                elif j == i:  # newest word fades in
                    parts.append("{\\alpha&HFF&\\t(0,180,\\alpha&H00&)}" + x["w"].lower() + "{\\alpha&H00&}")
                else:
                    parts.append("{\\alpha&HFF&}" + x["w"].lower() + "{\\alpha&H00&}")
            ev.append(dlg("Soft", s, e, "{\\pos(360,880)\\blur2}" + " ".join(parts)))
    return HEAD + st + EV + "\n".join(ev)


def s_outline_echo(words, **_):
    """Hollow word with two fading echo copies trailing above it."""
    st = f"Style: Hol,Helvetica Neue,150,&HFFFFFFFF,&HFFFFFFFF,{WHITE},&H00000000,1,0,0,0,100,100,0,0,1,4,0,5,30,30,0,1\n"
    ev = []
    for i, w in enumerate(words):
        txt = w["w"].upper().strip(",.")
        fs, e = fit(txt), word_end(words, i)
        for layer, (dy, a) in enumerate([(-150, "&HC0&"), (-75, "&H80&"), (0, "&H00&")]):
            ev.append(dlg("Hol", w["s"], e,
                          f"{{\\pos(360,{800 + dy})\\fs{fs}\\3a{a}\\fscx85\\fscy85\\t(0,120,\\fscx100\\fscy100)}}{txt}",
                          layer))
    return HEAD + st + EV + "\n".join(ev)


def s_outline_letters(words, **_):
    """Hollow word typed letter by letter over the word's duration (layout fixed, centred)."""
    st = f"Style: Hol,Helvetica Neue,150,&HFFFFFFFF,&HFFFFFFFF,{WHITE},&H00000000,1,0,0,0,100,100,0,0,1,4,0,5,30,30,0,1\n"
    ev = []
    for i, w in enumerate(words):
        txt, end = w["w"].upper().strip(",."), word_end(words, i)
        if not txt:
            continue
        step = max((w["e"] - w["s"]) / len(txt), 0.03)
        for k in range(len(txt)):
            s = w["s"] + k * step
            e = w["s"] + (k + 1) * step if k + 1 < len(txt) else end
            shown, hidden = txt[:k + 1], txt[k + 1:]
            ev.append(dlg("Hol", s, max(e, s + 0.02),
                          f"{{\\pos(360,760)\\fs{fit(txt)}}}{shown}" + (f"{{\\3a&HFF&}}{hidden}" if hidden else "")))
    return HEAD + st + EV + "\n".join(ev)


def s_typewriter_letters(words, **_):
    """Whole line typed letter by letter, bold white, centred lower third."""
    st = f"Style: Tl,Helvetica Neue,58,{WHITE},{WHITE},{BLACK},&H64000000,1,0,0,0,100,100,0,0,1,5,2,5,50,50,0,1\n"
    ev = []
    ls = lines(words, 3)
    for l, le in zip(ls, ends(ls, 0.4)):
        full = " ".join(x["w"].upper() for x in l)
        marks, pos = [], 0  # (time, chars revealed)
        for x in l:
            n = len(x["w"])
            step = max((x["e"] - x["s"]) / max(n, 1), 0.03)
            for c in range(n):
                marks.append((x["s"] + c * step, pos + c + 1))
            pos += n + 1
        for j, (t, n) in enumerate(marks):
            e = marks[j + 1][0] if j + 1 < len(marks) else le
            if e - t < 0.02:
                continue
            ev.append(dlg("Tl", t, e, "{\\pos(360,900)}" + full[:n] + "{\\alpha&HFF&}" + full[n:]))
    return HEAD + st + EV + "\n".join(ev)


def s_outline_tilt(words, **_):
    """Hollow word, alternating tilt left/right with a pop."""
    st = f"Style: Hol,Helvetica Neue,150,&HFFFFFFFF,&HFFFFFFFF,{WHITE},&H00000000,1,0,0,0,100,100,0,0,1,4,0,5,30,30,0,1\n"
    ev = []
    for i, w in enumerate(words):
        txt = w["w"].upper().strip(",.")
        rot = 7 if i % 2 else -7
        ev.append(dlg("Hol", w["s"], word_end(words, i),
                      f"{{\\pos(360,760)\\fs{fit(txt)}\\frz{rot}\\fscx70\\fscy70\\t(0,110,\\fscx104\\fscy104)\\t(110,170,\\fscx100\\fscy100)}}{txt}"))
    return HEAD + st + EV + "\n".join(ev)


def s_solid_hollow(words, **_):
    """Two words per screen, stacked: first solid white, second hollow outline; each appears when sung."""
    st = (f"Style: Sol,Helvetica Neue,120,{WHITE},{WHITE},{BLACK},&H80000000,1,0,0,0,100,100,0,0,1,3,2,5,30,30,0,1\n"
          f"Style: Hol,Helvetica Neue,120,&HFFFFFFFF,&HFFFFFFFF,{WHITE},&H00000000,1,0,0,0,100,100,0,0,1,4,0,5,30,30,0,1\n")
    ev = []
    pairs = lines(words, 2)
    for pr, pe in zip(pairs, ends(pairs, 0.3)):
        a = pr[0]["w"].upper().strip(",.")
        ev.append(dlg("Sol", pr[0]["s"], pe, f"{{\\pos(360,700)\\fs{fit(a, 120, 6)}\\fscx80\\fscy80\\t(0,100,\\fscx100\\fscy100)}}{a}"))
        if len(pr) > 1:
            b = pr[1]["w"].upper().strip(",.")
            ev.append(dlg("Hol", pr[1]["s"], pe, f"{{\\pos(360,830)\\fs{fit(b, 120, 6)}\\fscx80\\fscy80\\t(0,100,\\fscx100\\fscy100)}}{b}"))
    return HEAD + st + EV + "\n".join(ev)


def s_outline_accent(words, **_):
    """Hollow word whose stroke colour cycles white -> yellow -> cyan per word."""
    st = f"Style: Hol,Helvetica Neue,150,&HFFFFFFFF,&HFFFFFFFF,{WHITE},&H00000000,1,0,0,0,100,100,0,0,1,5,0,5,30,30,0,1\n"
    cols = [WHITE, YELLOW, "&H00FFE500"]
    ev = []
    for i, w in enumerate(words):
        txt = w["w"].upper().strip(",.")
        ev.append(dlg("Hol", w["s"], word_end(words, i),
                      f"{{\\pos(360,760)\\fs{fit(txt)}\\3c{cols[i % 3]}\\fscx85\\fscy85\\t(0,120,\\fscx100\\fscy100)}}{txt}"))
    return HEAD + st + EV + "\n".join(ev)


STYLES = {"01-karaoke": s_karaoke, "02-pop": s_pop, "03-highlight": s_highlight,
          "04-minimal": s_minimal, "05-editorial": s_editorial, "06-pov-hook": s_pov,
          "07-typewriter": s_typewriter, "08-neon": s_neon, "09-stack": s_stack,
          "10-cinematic": s_cinematic, "11-outline": s_outline,
          "12-outline-fill": s_outline_fill, "13-typewriter-mono": s_typewriter_mono,
          "14-outline-typed": s_outline_typed, "15-typewriter-soft": s_typewriter_soft,
          "16-outline-echo": s_outline_echo,
          "17-outline-letters": s_outline_letters, "18-typewriter-letters": s_typewriter_letters,
          "19-outline-tilt": s_outline_tilt, "20-solid-hollow": s_solid_hollow,
          "21-outline-accent": s_outline_accent}


def arg(name, default=""):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


def main():
    video, wj, mj = map(Path, sys.argv[1:4])
    mid, out_dir = sys.argv[4], Path(sys.argv[5])
    layout = arg("--layout", "crop")  # crop|blur|track
    drop = {w.strip().lower() for w in arg("--drop-words").split(",") if w.strip()}
    m = next(x for x in json.loads(mj.read_text())["moments"] if x["id"] == mid)
    dur = m["end"] - m["start"]
    words = words_in(json.loads(wj.read_text()), m["start"], m["end"], m.get("fix"))
    # drop mis-heard words only at the edges of the clip (e.g. half-caught first/last word)
    while words and words[0]["w"].lower().strip(",.") in drop:
        words.pop(0)
    while words and words[-1]["w"].lower().strip(",.") in drop:
        words.pop()
    out_dir.mkdir(parents=True, exist_ok=True)
    wanted = [s.strip() for s in arg("--styles").split(",") if s.strip()]
    for name, fn in STYLES.items():
        if wanted and not any(name.startswith(x) for x in wanted):
            continue
        ass = out_dir / f"{mid}__{name}.ass"
        ass.write_text(fn(words, hook=arg("--hook"), header=arg("--header"), dur=dur) + "\n")
        mp4 = out_dir / f"{mid}__{name}.mp4"
        render(video, ass, m["start"], m["end"], mp4, m.get("layout", layout))
        print("ok", mp4.name)


if __name__ == "__main__":
    main()
