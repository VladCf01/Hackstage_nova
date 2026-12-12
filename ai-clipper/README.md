# ai-clipper

Din un video lung (podcast, concert, videoclip) face clipuri verticale 9:16 (720×1280) cu subtitrări karaoke arse în video. Pentru fiecare clip scrie un `manifest.json` cu start/end față de video-ul original, etichetă, motivul alegerii și un scor. Asta e partea „AI moments + auto captions” din Clip Studio.

Download-ul, transcrierea, încadrarea și randarea rulează local, gratis. Singurul pas care cheamă un API e alegerea momentelor (`pick_moments.py`, Claude), care costă ~$0.14 pe un podcast de o oră.

## Pipeline

| Pas | Ce face | Tool | Output |
|---|---|---|---|
| 1. Ingest | descarcă video din link (sau folosești un fișier local) | `yt-dlp` | `media/raw/<id>.h264.mp4` |
| 2. Transcriere | text cu timp pe fiecare cuvânt | `mlx_whisper` (local) | `<id>.words.json` |
| 2b. Analiză | foaie cu energie audio (LUFS) + replici repetate | `pipeline/analyze.py` | text în terminal |
| 3. Momente | alege 7–60 s per moment, cu etichetă, motiv, scor | `pipeline/pick_moments.py` (Claude API) sau manual | `moments-<slug>.json` |
| 4. Randare | taie 9:16, reîncadrează, arde subtitrările | `pipeline/make_clips.py` (ffmpeg + libass, OpenCV pentru `track`) | `*.mp4` + `*.ass` + `manifest.json` |
| 5. Import în aplicație | manifest → SQL pentru `kits` + `kit_moments` | `pipeline/to_app_sql.py` | `import.sql` |

## Instalare (macOS, Apple Silicon)

```bash
brew install ffmpeg node              # ffmpeg trebuie să aibă libass: ffmpeg -filters | grep " ass "
cd ai-clipper
pip install -r requirements.txt
```
- Modelul de detecție a fețelor (YuNet, 230 KB, licență MIT) e deja în `pipeline/models/`. Sursa: `https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx`.
- `mlx_whisper` merge **doar pe Apple Silicon**. Pe Linux, Windows sau Intel: `pip install openai-whisper`, cu aceleași flaguri (comanda `whisper`).
- OpenCV e necesar doar pentru `--layout track`. Fără el, `crop` și `blur` merg la fel.

## Rulare: comenzile exacte

Intrarea e **un link** (YouTube, TikTok, IG) **sau un fișier video local**. Comenzile se rulează din `ai-clipper/`.

```bash
# 1. ingest (sări peste dacă ai deja fișierul; pune-l în media/raw/)
yt-dlp --js-runtimes node -S "vcodec:h264,res:1080,acodec:m4a" -f "bv*+ba/b" --no-playlist \
  --merge-output-format mp4 -o "media/raw/%(id)s.h264.%(ext)s" "<LINK>"

# 2. transcriere (--language ro pentru română; --condition-on-previous-text False e OBLIGATORIU pe muzică,
#    altfel Whisper intră în buclă pe instrumental)
mkdir -p media/work
ffmpeg -i media/raw/<id>.h264.mp4 -ac 1 -ar 16000 media/work/audio.wav
mlx_whisper media/work/audio.wav --model mlx-community/whisper-large-v3-turbo --language ro \
  --word-timestamps True --condition-on-previous-text False --hallucination-silence-threshold 2 \
  --output-format json --output-dir media/work --output-name <id>.words
#    (mlx_whisper scrie media/work/<id>.words.json)

# 2b. foaia de analiză pentru alegerea momentelor
python3 pipeline/analyze.py media/raw/<id>.h264.mp4 media/work/<id>.words.json > media/work/analysis.txt

# 3. momentele, automat cu Claude (cere ANTHROPIC_API_KEY; --media adaugă loudness, util la concerte)
python3 pipeline/pick_moments.py media/work/<id>.words.json media/work/moments-<slug>.json \
  --type podcast --title "<titlu>" --artist "<artist>" --youtube-id <id>
#    (sau scrii fișierul de mână; formatul e mai jos)

# 4. randare
python3 pipeline/make_clips.py media/raw/<id>.h264.mp4 media/work/<id>.words.json \
  media/work/moments-<slug>.json media/clips-<slug> --layout track

# 5. import în aplicație (SQL; video-ul sursă trebuie urcat întâi, apoi dai URL-ul lui)
python3 pipeline/to_app_sql.py media/clips-<slug>/manifest.json --artist-slug antonia --song "Levitate" \
  --video-url <URL video sursă> --words media/work/<id>.words.json > import.sql
psql "$DATABASE_URL" -f import.sql
```

**Alegerea automată a momentelor** (`pick_moments.py`): trimite transcrierea numerotată la Claude (`claude-sonnet-5-5` implicit, `--model` pentru altul) cu rubrica din playbook (refren/hype la muzică, replici citabile de 20–45 s la podcast). Primește înapoi JSON structurat: segmentele de început/sfârșit, primele/ultimele cuvinte (ca să taie cât mai aproape de început/sfârșit de propoziție; nu iese mereu perfect, verifică marginile), etichetă, motiv, scor și corecturi de cuvinte. Scriptul aliniază pe timpii cuvintelor, păstrează 7–60 s (taie la sfârșit de propoziție dacă depășește) și scrie `moments-<slug>.json`. Pe podcastul de 1 h: ~35 s, ~51k tokeni input + ~4k output, **~$0.14**. Exemplu real de output: `samples/antonia-dabravo/moments-auto-claude.json`. Rezultatul e o propunere: echipa artistului aprobă sau scoate momente în aplicație. Atenție: rubrica nu are încă reguli de brand safety, deci poate propune și subiecte sensibile (în exemplu: povești despre fani agresivi sau mesaje cu tentă sexuală). Filtrarea o face omul, la aprobare.

**Importul** (`to_app_sql.py`): creează un `kit` (status `pending`, ca echipa să-l aprobe) cu momentele în `kit_moments`, sortate după scor, totul într-o tranzacție. `kind`: `podcast` → `bts`, `music_video` → `song` (sau `--kind`). `lyric` = începutul subtitrării, corectat, pe un rând. `why`/`score` nu au coloane, așa că apar ca comentarii în SQL. Testat pe schema reală din `rehearsal/src/db/schema.sql`; exemplu: `samples/antonia-dabravo/import-example.sql`.

**Layout** (flag global sau `"layout"` per moment, care are prioritate):
- `crop` (implicit): crop fix pe centru. Bun pentru videoclipuri și prim-planuri.
- `blur`: tot cadrul peste o copie blurată. Bun pentru cadre largi de concert.
- `track`: pentru podcasturi și interviuri multi-cam. Pe fiecare shot detectează fața și centrează crop-ul pe ea; dacă persoana se mișcă, cadrul o urmărește lin; pe cadrele largi trece pe blur. Tăieturile sunt exacte la nivel de frame.

**Stiluri de subtitrare** (opțional): `pipeline/caption_styles.py` randează același moment în mai multe stiluri. Stilurile alese de echipă sunt în `pipeline/chosen-styles.txt`. Exemplu:
`python3 pipeline/caption_styles.py <video> <words.json> <moments.json> <moment_id> <out_dir> --layout track --styles 07,11`

## Intrare: `moments-<slug>.json`

```json
{
  "source": { "youtube_id": "g_TOuKsXbRs", "title": "...", "artist": "Antonia",
              "type": "podcast", "duration_s": 3603, "rights": "demo only" },
  "moments": [
    { "id": "02-bad-cop", "label": "„I'm bad cop” (mama a 3 copii)", "start": 672.32, "end": 703.68,
      "kind": "quote", "why": "...", "score": 0.86, "layout": "track",
      "fix": { "alucat": "aruncat" } }
  ]
}
```
- `fix` (opțional) corectează cuvinte auzite greșit de Whisper doar în subtitrări (`""` șterge cuvântul).
- Durata unui moment trebuie să fie între 7 și 60 s.

## Ieșire: câmp cu câmp

`media/clips-<slug>/manifest.json`: exemplu real în `samples/antonia-dabravo/manifest.json`.

**`source`**, o dată per video:

| Câmp | Tip | Exemplu | Ce e |
|---|---|---|---|
| `youtube_id` | string | `"g_TOuKsXbRs"` | ID-ul sursei (link: `https://youtu.be/<id>`) |
| `title` | string | `"DA BRAVO! Podcast #82 cu Antonia"` | titlul video-ului sursă |
| `artist` | string | `"Antonia"` | |
| `type` | string | `"podcast"` | `concert` / `music_video` / `podcast` |
| `duration_s` | number | `3603` | durata sursei, în secunde |
| `method`, `rights` | string | | cum s-au ales momentele și drepturile |

**`clips[]`**, câte unul per clip:

| Câmp | Tip | Exemplu | Ce e |
|---|---|---|---|
| `id` | string | `"02-bad-cop"` | ID stabil al momentului |
| `label` | string | `"„I'm bad cop” (mama a 3 copii)"` | titlul/eticheta momentului |
| `start`, `end` | number (s) | `672.32`, `703.68` | **față de video-ul original**, aliniate pe timpii cuvintelor |
| `kind` | string | `"quote"` | `quote` / `story` / `reaction` / `chorus` / `hype` / … |
| `why` | string | `"Antonia despre…"` | de ce l-a ales AI-ul |
| `score` | number 0–1 | `0.86` | cât de bun e pentru TikTok/Reels |
| `layout` | string | `"track"` | cum s-a reîncadrat |
| `fix` | object | `{"alucat":"aruncat"}` | corecturile aplicate subtitrărilor (dacă există) |
| `file` | string | `"02-bad-cop.mp4"` | clipul randat (H.264/AAC, 30 fps, faststart) |
| `captions` | string | `"02-bad-cop.ass"` | subtitrările, editabile |
| `width`, `height` | number | `720`, `1280` | dimensiunea clipului |

**Subtitrările cu timp pe cuvânt** se găsesc în două locuri:
1. `<id>.ass` (Advanced SubStation): o linie pe rând de 1–3 cuvinte, timpi **relativi la începutul clipului**, iar `{\kf56}` = durata cuvântului în centisecunde:
   `Dialogue: 0,0:00:00.20,0:00:01.26,Cap,,0,0,0,,{\kf56}CUM {\kf12}TE {\kf39}DESCURCI`
   Acesta e textul final, cu corecturile `fix` aplicate.
2. `<id>.words.json` (Whisper brut, **fără** corecturile `fix`), cu timpi **absoluți** față de sursă:
   `segments[].words[] = {"word": " asta", "start": 846.48, "end": 846.64, "probability": 0.07}`
   Pentru un clip iei cuvintele cu mijlocul în `[start, end]`.

## Cum se potrivește cu aplicația (`rehearsal/`)

Față de `manifest.json` din `docs/superurzi/SUPERURZI-CLIPPING-PLAYBOOK.md` (Faza 7), formatul e același. În plus are `layout` și `fix`, iar `source` are `method`/`rights`. Tool-ul nu a fost schimbat ca să se potrivească; maparea pe schema reală (`rehearsal/src/db/schema.sql`) e:

| Aplicație | Din ai-clipper |
|---|---|
| `kits.video_url` | video-ul **sursă** (aplicația taie singură din el după `start_s`/`end_s`). Nu e în git; trebuie urcat în storage (ex. Vercel Blob). |
| `kits.title` / `kits.duration_s` | `source.title` / `source.duration_s` |
| `kits.kind` | `source.type`. Atenție: schema acceptă doar `concert / studio / bts / song`, deci **`podcast` pică check-ul**. Fie se adaugă `podcast` în schemă, fie se mapează pe `bts`. |
| `kits.song_id`, `artist_id` | nu le dă tool-ul; le alege echipa la import |
| `kit_moments.start_s` / `end_s` | `clips[].start` / `end` |
| `kit_moments.label` | `clips[].label` |
| `kit_moments.lyric` | textul subtitrării (din `.ass`, fără tag-uri) sau o replică scurtă din el |
| `kit_moments.sort` | ordinea după `score` descrescător |
| — (nu există coloane) | `why`, `score`, `kind`, `file`, `captions`: pentru ele ar trebui coloane noi, dacă aplicația vrea să le arate echipei artistului |
| clipurile randate `*.mp4` | opționale pentru aplicație (ea randează din sursă); utile ca preview/„clip gata făcut” |

## Cost și durată pentru 1 h de video

**Local (cum rulează acum), măsurat pe podcastul de 1 h din samples, MacBook Apple Silicon:**

| Pas | Durată | Cost |
|---|---|---|
| Download 1 h, 1080p (~500 MB) | ~5 min (depinde de net) | 0 |
| Transcriere Whisper large-v3-turbo | 7 min 45 s | 0 |
| Alegere momente (`pick_moments.py`, Claude Sonnet 5.5) | ~35 s | ~$0.14 (măsurat: 51k tokeni input, 4k output) |
| Randare 8 clipuri cu `track` | ~65–75 s | 0 |

**În cloud (estimare, nemăsurat)**, pentru 1 h → 8–9 clipuri: transcriere API ~$0.15 + alegere momente cu Claude Sonnet 5.5 (~36k tokeni input + ~10k output) ~$0.17 + randare în sandbox ~$0.10 ≈ **$0.40 (~1,80 lei)**.

## Variabile de mediu / chei

| Variabilă | Pentru | Obligatorie |
|---|---|---|
| `ANTHROPIC_API_KEY` | `pick_moments.py` (pasul 3 automat) | doar dacă folosești alegerea automată; restul pipeline-ului nu are nevoie de chei |
| `DATABASE_URL` | doar pentru a rula `import.sql` cu `psql` | nu (scriptul doar scrie SQL) |

Vezi `.env.example`. Nu pune chei în cod.

## Exemplu: `samples/antonia-dabravo/`

Sursă: *DA BRAVO! Podcast #82 cu Antonia* (`g_TOuKsXbRs`, 1 h, 1080p). Video-ul sursă **nu** e în repo (500 MB).

| Fișier | Ce e |
|---|---|
| `manifest.json` | output-ul tool-ului, exact cum îl scoate (8 clipuri) |
| `*.ass` | subtitrările pentru toate cele 8 clipuri |
| `02-bad-cop.mp4` (31 s, 5.8 MB), `07-buna-seara-timisoara.mp4` (34 s, 7.8 MB) | **doar 2 din cele 8** clipuri randate, ca să nu umflăm repo-ul |
| `moments-antonia-dabravo.json` | intrarea pasului 4 (momentele alese) |
| `g_TOuKsXbRs.words.json` | transcrierea completă cu timpi pe cuvânt (Whisper brut) |
| `moments-auto-claude.json` | 8 momente alese **automat** de `pick_moments.py` pe același podcast, pentru comparație cu cele alese manual. Se suprapun parțial (5 din 8 la primul test) și diferă puțin de la o rulare la alta: e o propunere pe care echipa o filtrează, nu o listă finală. |
| `import-example.sql` | SQL-ul generat de `to_app_sql.py` pentru acest podcast |
| `snap_moments_dabravo.py` | cum s-a generat fișierul de momente: aliniere pe timpii cuvintelor + corecturile Whisper. Momentele sunt scrise de mână în el, deci e un exemplu, nu un tool general. |

**Drepturi:** material terț (© DA BRAVO! / Mihai Bobonete, Antonia), doar pentru demo intern HACKSTAGE. **Repo-ul trebuie să rămână privat.** Clipurile rămân în istoricul git chiar dacă sunt șterse ulterior. În produs, footage-ul vine uploadat de echipa artistului, nu descărcat de pe YouTube (descărcarea încalcă ToS-ul YouTube).

## Ce lipsește / următorii pași

1. **Coloane în aplicație pentru `why`/`score`** și `podcast` în `kits.kind`, ca echipa artistului să vadă de ce a ales AI-ul un moment.
2. **Versuri oficiale:** forced alignment pe versurile de la label, ca subtitrările să nu mai aibă greșeli Whisper.
3. **Un singur buton:** pașii 1–5 legați într-o comandă / un job în cloud (Vercel Sandbox), pornit când echipa urcă un video.

## Documentație extinsă

`docs/superurzi/SUPERURZI-CLIPPING-PLAYBOOK.md` descrie pas cu pas ingest, analiză, rubrica de alegere a momentelor, randare și QA. **E puțin mai veche decât codul de aici**: nu are încă `--layout track`, câmpul `fix` și `layout` per moment. Pentru acestea, acest README e sursa corectă.
