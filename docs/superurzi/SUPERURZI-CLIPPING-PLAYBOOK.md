# Superurzi Clip Studio: playbook pentru clipping, editare și analiză video

> **Pentru agentul AI (Claude Code / Cursor / alt agent) care primește acest fișier:**
> Acesta e un playbook executabil. Urmează fazele **în ordine**. Nu sări peste verificări.
> Scripturile complete sunt în **Anexa A și B**: creează-le exact cum sunt, nu le rescrie.
> Când un pas cere o decizie (momentele de clipuit), aplică rubrica din **Faza 4** și scrie decizia în JSON.

---

## 0. Context (de citit o dată)

**Proiect:** Superurzi, o aplicație de superfani pitchuită la Global Records la HACKSTAGE (București, 12–13 Dec 2026).
**Clip Studio:** fanii taie clipuri verticale din materialul oficial al artiștilor (videoclipuri, concerte, podcasturi), le postează de pe conturile lor și primesc puncte în funcție de views.
**Ce face acest pipeline:** primește un URL (sau un fișier) → descarcă → transcrie cuvânt cu cuvânt → analizează energia audio → alege momentele cele mai bune → randează clipuri **720×1280 (9:16)** cu **subtitrări karaoke arse în video** și un `manifest.json` pe care platforma îl citește.

**Deja produs (referință de calitate):**
- Gran Error x ANTONIA – *Levitate* (videoclip, 2:14) → 5 clipuri
- Antonia – LIVE @ GALAXIA Festival, NIBIRU 2026 (concert, 38:44) → 9 clipuri (refrene + momente hype + premiera live)

**Drepturi:** descărcarea de pe YouTube e doar pentru **demo intern / juriu**. În produsul real, footage-ul îl urcă echipa artistului. Nu publica nimic din clipuri.

---

## 1. Toolchain

| Tool | Rol | Instalare (macOS) | Notă |
|---|---|---|---|
| `yt-dlp` (versiune **recentă**, ≥ 2026.12) | download YouTube/TikTok/IG | `pip install -U "yt-dlp[default]"` | o versiune veche → **HTTP 403** |
| `node` (sau `deno`) | runtime JS pentru yt-dlp (semnături YouTube) | `brew install node` | trece `--js-runtimes node` |
| `ffmpeg` + `ffprobe` cu **libass** | tăiere, crop 9:16, subtitrări, loudness | `brew install ffmpeg` | verifică cu `ffmpeg -filters \| grep " ass "` |
| `mlx_whisper` | transcriere locală cu timestamp-uri pe cuvânt, fără API key | `pip install mlx-whisper` | **doar Apple Silicon**. Pe Linux/Windows/Intel: `pip install openai-whisper` și aceleași flaguri (`whisper` CLI) |
| Python 3.10+ | rulează `analyze.py` + `make_clips.py` | – | doar stdlib, fără dependențe |
| Agentul AI (Claude) | **alege momentele** din foaia de analiză | – | e pasul de „judecată”, vezi Faza 4 |

**Verificare rapidă (rulează înainte de orice):**
```bash
yt-dlp --version          # trebuie să fie 2026.12.xx sau mai nou
ffmpeg -hide_banner -filters | grep -E " (ass|ebur128) "
mlx_whisper --help >/dev/null && echo whisper-ok
node --version
df -h ~                   # IMPORTANT: un concert de 40 min la 1080p60 ocupă ~1.7 GB, iar merge-ul cere încă pe atât
```

---

## 2. Structura proiectului

```
superurzi-clipping/
  pipeline/
    analyze.py          # Anexa A
    make_clips.py       # Anexa B
    moments-<slug>.json # scris de agent în Faza 4
    <id>.words.json     # transcrierea Whisper
  media/                # NU intră în git (.gitignore: media/)
    raw/                # download-uri
    work/               # wav-uri, frame-uri de verificare
    clips-<slug>/       # output final: *.mp4 + *.ass + manifest.json
```

---

## 3. Roadmap: fazele, în ordine

### Faza 1: Ingest (download)

**Videoclip sau clip scurt (< 10 min):**
```bash
cd media/raw
yt-dlp --no-playlist --js-runtimes node \
  -S "vcodec:h264,res:1080,acodec:m4a" -f "bv*+ba/b" \
  --merge-output-format mp4 --write-info-json \
  -o "%(id)s.h264.%(ext)s" "<URL>"
```

**Concert lung (> 20 min), când spațiul e limitat:** descarcă **fără merge** și lucrează pe stream-uri separate:
```bash
yt-dlp --no-playlist --js-runtimes node -S "vcodec:h264,res:1080,acodec:m4a" \
  -f "bv*,ba" --write-info-json -o "%(id)s.%(format_id)s.%(ext)s" "<URL>"
# → <id>.299.mp4 (video) + <id>.140.m4a (audio); la randare folosește --audio <id>.140.m4a
```

Reguli:
- **Mereu `--no-playlist`.** URL-urile cu `&list=RD...` (radio) altfel descarcă zeci de videouri.
- **Ignoră `&t=...s` din URL.** Se procesează **tot** videoul de la început, dacă userul nu cere altfel.
- **Cere H.264** (`-S vcodec:h264`). AV1/VP9 nu merg în QuickTime și în multe editoare.
- Citește metadata din `.info.json`: `title`, `channel`, `duration`, `chapters` (dacă există capitole, folosește-le ca hartă a pieselor).

**Verificare:** `ffprobe -v error -show_entries stream=codec_name,width,height:format=duration -of compact <fișier>`. Trebuie să apară `h264` + `aac` și durata completă.

### Faza 2: Transcriere cuvânt cu cuvânt

```bash
ffmpeg -v error -y -i <video_sau_audio> -ac 1 -ar 16000 media/work/audio.wav
mlx_whisper media/work/audio.wav \
  --model mlx-community/whisper-large-v3-turbo \
  --word-timestamps True \
  --condition-on-previous-text False \
  --hallucination-silence-threshold 2 \
  --output-format json --output-dir pipeline --output-name <id>.words
```

**CRITIC:** `--condition-on-previous-text False` e obligatoriu pe muzică. Fără el, Whisper intră în buclă pe drop-urile instrumentale („let, let, let…” zeci de secunde). Dacă vezi în output o linie repetată de > 20 de ori într-un singur segment, re-rulează cu flagul ăsta.

**Verificare:** deschide JSON-ul. Fiecare `segments[].words[]` trebuie să aibă `word`, `start`, `end`. Șterge `audio.wav` după (concertele au ~75 MB pe wav).

### Faza 3: Analiză (foaia pentru alegerea momentelor)

```bash
python3 pipeline/analyze.py <video_sau_audio> pipeline/<id>.words.json --window 10 > media/work/<id>.analysis.txt
```
Output:
- **ENERGY**: loudness EBU R128 pe ferestre de 10 s. Barele lungi și `*` (top 10%) = hype: drop-uri, refrene, publicul care cântă.
- **LYRICS**: transcrierea cu `mm:ss`. `xN` = linia se repetă de N ori, deci aproape sigur e refren sau hook.

Opțional, pentru încadrare: un contact sheet ca să vezi unde e subiectul în cadru.
```bash
ffmpeg -v error -y -i <video> -vf "fps=1/30,scale=320:-1,tile=6x4" -frames:v 1 media/work/sheet.jpg
```

### Faza 4: Alegerea momentelor (pasul de judecată al agentului)

Citește `analysis.txt` și scrie `pipeline/moments-<slug>.json`. **Rubrica:**

| Tip | Cum îl recunoști | Prioritate |
|---|---|---|
| **Refren / hook** | linie cu `xN` mare; titlul piesei în versuri | foarte mare |
| **Hype** | fereastră ENERGY în top 10%; „Hey!”, „Go!”, drop după build-up | foarte mare |
| **Moment exclusiv** | „first time we sing this”, premieră, guest pe scenă, artistul vorbește cu publicul | maxim (nu există altundeva) |
| **Refren în română** | versuri RO pentru publicul local | bonus |
| **Loop scurt (7–10 s)** | o singură frază „chantable”, bună pentru trend sau dans | include 1 per piesă de top |
| **Outro / mulțumiri** | „Thank you”, „I am <artist>” | mic, maximum 1 |

Reguli dure:
- Durată **7–60 s** (scriptul refuză altceva). Ideal **15–30 s**.
- Începe **cu 0.3–0.5 s înainte** de primul cuvânt și termină **după** ultimul cuvânt al frazei. Nu tăia în mijlocul unui cuvânt.
- Un concert de ~40 min → **8–10 clipuri**. Un videoclip de ~3 min → **4–5 clipuri**.
- Nu inventa titluri de piese. Dacă nu ești sigur, etichetează după vers („Make my body go, bing bing bong”).
- Evită cover-urile după alți artiști (drepturi).
- Fiecare moment are `why` (o frază) și `score` (0–1), pe care platforma le arată echipei artistului.

**Schema `moments-<slug>.json`:**
```json
{
  "source": {
    "youtube_id": "JuPk9VTSpcU",
    "title": "Antonia - LIVE @ GALAXIA Festival — NIBIRU 2026 (FULL)",
    "artist": "Antonia",
    "type": "concert | music_video | podcast",
    "duration_s": 2324,
    "rights": "demo only"
  },
  "moments": [
    {"id": "07-dependent-de-tine", "label": "Dependent de tine (RO chorus)",
     "start": 1625.5, "end": 1650.0, "kind": "chorus | hype | exclusive | loop | outro",
     "why": "Romanian chorus inside the loudest block of the show", "score": 0.92}
  ]
}
```

**Podcasturi / interviuri:** aceeași schemă. „Refren” devine **replică citabilă**: o afirmație puternică, o poveste cu punchline sau o opinie controversată, de 20–45 s, care începe la începutul unei propoziții. ENERGY contează mai puțin, râsetele sunt un semnal bun.

### Faza 5: Randare clipuri 9:16

```bash
python3 pipeline/make_clips.py <video.mp4> pipeline/<id>.words.json pipeline/moments-<slug>.json media/clips-<slug> \
  [--layout crop|blur] [--audio <audio.m4a>]
```
- `--layout crop` (implicit): scalează la 1280 px înălțime și taie pe centru. Merge pentru prim-planuri și videoclipuri.
- `--layout blur`: tot cadrul, centrat peste o copie blurată. **Folosește-l pentru cadre largi de scenă** (la concert, artistul e mic pe mijloc și dispare la crop).
- `--audio`: doar când video și audio sunt fișiere separate (Faza 1, varianta pentru concerte).
- Output per moment: `<id>.mp4` (H.264/AAC, 30 fps, faststart), `<id>.ass` (subtitrările, editabile) și un `manifest.json` comun.

Stil subtitrări (în `build_ass`): Helvetica Neue Bold 62, majuscule, max 3 cuvinte pe linie, fill **galben karaoke** pe cuvântul cântat, contur negru, în treimea de jos (MarginV 330). Pe Linux schimbă `FONT` în `"DejaVu Sans"` sau `"Arial"`.

### Faza 6: QA (obligatoriu înainte de livrare)

1. **Tehnic:** `ffprobe` pe fiecare clip → `h264 720x1280` + `aac`, durata = end − start.
2. **Vizual:** un frame din mijlocul fiecărui clip, într-un contact sheet. Verifică:
   - subiectul (artistul) e în cadru → altfel re-randează acel moment cu `--layout blur`
   - subtitrările se citesc, nu ies din cadru și nu acoperă fața
```bash
cd media/clips-<slug>; i=0; for f in *.mp4; do d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f"); \
  ffmpeg -v error -y -ss $(echo "$d/2"|bc -l) -i "$f" -frames:v 1 -vf scale=240:-1 ../work/c$i.jpg; i=$((i+1)); done; \
  ffmpeg -v error -y -i ../work/c%d.jpg -vf tile=${i}x1 ../work/qa.jpg
```
3. **Text:** Whisper greșește versuri pe live („lay” în loc de „let”, „Marabou” în loc de „my boo”). Dacă ai versurile oficiale, corectează în `<id>.ass` (textul dintre tag-uri `{\kf..}`), apoi re-randează.
4. **Spațiu:** `df -h ~`. Șterge `audio.wav`, frame-urile și stream-urile separate după ce ai livrat.

### Faza 7: Livrare / integrare în platformă

- Copiază `media/clips-<slug>/*.mp4` + `manifest.json` în folderul de livrare (sau upload în storage, ex. Vercel Blob).
- `manifest.json` = `source` + `clips[]`, cu `id, label, start, end, kind, why, score, file, captions, width, height`. Asta se mapează direct pe tabelul **moments** din Clip Studio: echipa artistului aprobă momentele, fanul alege unul sau ajustează start/end (7–60 s).
- În demo: înlocuiește video-urile placeholder din aplicația rehearsal cu aceste clipuri și marchează momentele din manifest.

---

## 4. Probleme cunoscute → fix

| Simptom | Cauză | Fix |
|---|---|---|
| `HTTP Error 403: Forbidden` la download | yt-dlp vechi / lipsește runtime JS | `pip install -U "yt-dlp[default]"` + `--js-runtimes node` |
| Se descarcă un playlist întreg | URL cu `&list=` | `--no-playlist` |
| Video-ul nu pornește în QuickTime / Premiere | codec AV1 | `-S "vcodec:h264"` |
| `Postprocessing: Conversion failed` / `no space left on device` | disk plin la merge | `df -h`; varianta `-f "bv*,ba"` fără merge + `--audio` la randare |
| Transcriere „let, let, let…” zeci de secunde | buclă Whisper pe instrumental | `--condition-on-previous-text False --hallucination-silence-threshold 2` |
| Artistul lipsește din clip | cadru larg, crop pe centru | `--layout blur` pentru acel moment |
| Subtitrările nu apar | ffmpeg fără libass / path cu spații | `brew reinstall ffmpeg`; ține căile `.ass` fără spații |
| Comanda se blochează > 10 min | concert lung + transcriere | rulează în background și verifică periodic; turbo face ~40 min de audio în câteva minute pe M-series |

---

## 5. Roadmap de produs (după demo)

1. **Momente complet automate:** trimite `analysis.txt` la Claude API (`claude-sonnet-5-5`) cu rubrica din Faza 4 ca system prompt și `moments.json` ca output structurat (JSON schema). Nu mai e nevoie de alegere manuală.
2. **Reframe inteligent:** face/person tracking (MediaPipe) → crop care urmărește artistul, în loc de crop fix pe centru.
3. **Versuri oficiale:** forced alignment (ex. `whisperx` / `aeneas`) cu versurile de la label → zero greșeli în subtitrări.
4. **Editor în app:** fanul mută start/end, schimbă textul din `.ass` și alege stilul subtitrărilor; randarea se face server-side (ffmpeg în Vercel Sandbox sau worker).
5. **Scene detection** (`ffmpeg select='gt(scene,0.3)'`) ca semnal extra: tăieturile de cameră dese = energie vizuală.
6. **Ingest oficial:** upload direct de la echipa artistului (S3/Blob) în loc de YouTube. Rezolvă drepturile.

---

## Anexa A: `pipeline/analyze.py`

```python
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
```

## Anexa B: `pipeline/make_clips.py`

```python
#!/usr/bin/env python3
"""Cut vertical 720x1280 clips with burnt-in karaoke captions.

Usage:
  python3 make_clips.py <video.mp4> <whisper.json> <moments.json> <out_dir> [--layout crop|blur] [--audio separate_audio.m4a]

whisper.json = output of `mlx_whisper ... --word-timestamps True --output-format json`
moments.json = {"source": {...}, "moments": [{"id","start","end",...}]}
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


def words_in(whisper, start, end):
    out = []
    for seg in whisper["segments"]:
        for w in seg.get("words", []):
            if w["end"] > start and w["start"] < end:
                out.append({"w": w["word"].strip(), "s": max(w["start"], start) - start,
                            "e": min(w["end"], end) - start})
    return [w for w in out if w["w"]]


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
    for line in chunk(words):
        start, end = line[0]["s"], line[-1]["e"] + 0.25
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
    if layout == "blur":
        vf = (f"split[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=20:2[bg];"
              f"[b]scale={W}:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,ass={ass_path}")
    else:
        vf = f"scale=-2:{H},crop={W}:{H},ass={ass_path}"
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-ss", f"{start:.3f}", "-i", str(video),
        *(["-ss", f"{start:.3f}", "-i", str(audio), "-map", "0:v", "-map", "1:a"] if audio else []),
        "-t", f"{end - start:.3f}",
        "-filter_complex" if layout == "blur" else "-vf", vf,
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
        ass.write_text(build_ass(words_in(whisper, m["start"], m["end"])))
        mp4 = out_dir / f"{m['id']}.mp4"
        render(video, ass, m["start"], m["end"], mp4, layout, audio)
        manifest.append({**m, "file": mp4.name, "captions": ass.name, "width": W, "height": H})
        print(f"ok {mp4.name} {dur:.1f}s")
    (out_dir / "manifest.json").write_text(json.dumps({"source": moments["source"], "clips": manifest}, indent=2))


if __name__ == "__main__":
    main()
```

---

## Prompt de start pentru agent (copy-paste)

> Citește `SUPERURZI-CLIPPING-PLAYBOOK.md` integral. Creează `pipeline/analyze.py` și `pipeline/make_clips.py` exact din Anexele A și B. Rulează verificarea din secțiunea 1. Apoi, pentru URL-ul `<URL>`, execută Fazele 1–6 în ordine. La Faza 4 aplică rubrica și scrie `moments-<slug>.json`. La final dă-mi lista clipurilor (id, durată, de ce) și contact sheet-ul de QA. Nu publica nimic; e material doar pentru demo.
