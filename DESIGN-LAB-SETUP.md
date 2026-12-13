# Clip Studio v2 + zona Global (setup local)

Integrarea tool-ului de clipping (ai-clipper) în platformă și zona pentru echipa Global. Lucrat pe branch-ul
`design-lab`, adus pe `main` pe 12 dec 2026.

**Fără setup suplimentar aplicația merge ca înainte:** fără video-urile de 1080p seed-ul folosește materialul din git
(videoclipul Levitate în 720p, cu subtitrări și încadrare, plus Studio și Backstage); fără `STAFF_SESSION_SECRET`
zona de staff rămâne deschisă, ca înainte de login.

## Ce conține
- **Clip Studio v2** (fani): 6 video-uri lungi la 1080p (4 videoclipuri, podcast, concert) cu momentele alese de pipeline
  (tip, motiv, scor, încadrare aprobată), preview pe canvas identic cu exportul (încadrare automată, text, 14 stiluri
  de subtitrare filtrate pe format), export 1080×1920.
- **Zona Global** (`/global`, login): `/label` (material nou prin upload sau link → procesare automată → verificare →
  publicare) și `/staff` (aprobări, campanie, cifre).
- **AI moments**: Claude API dacă e setat `ANTHROPIC_API_KEY`, altfel Claude Code local (`claude -p`, abonamentul Claude).

## Instalare pe alt laptop (macOS, Apple Silicon)
```bash
brew install ffmpeg node && pip install -r ai-clipper/requirements.txt   # yt-dlp, mlx-whisper, opencv, anthropic
cd rehearsal && npm ci
cp .env.example .env.local    # STAFF_SESSION_SECRET (orice șir lung) pornește login-ul Global; ANTHROPIC_API_KEY e opțional
```

### Video-urile sursă (nu sunt în git, sunt prea mari)
Pune-le în `rehearsal/public/material/` cu exact aceste nume (transcrierile, încadrarea și posterele sunt deja în repo):

| Fișier | Sursă |
|---|---|
| `levitate-1080.mp4` | Gran Error x ANTONIA – Levitate, `https://www.youtube.com/watch?v=X60I9C0zTK0` (1440×1080) |
| `dabravo-82-1080.mp4` | DA BRAVO! Podcast #82 cu Antonia, `https://www.youtube.com/watch?v=g_TOuKsXbRs` (1080p) |
| `galaxia-1080.mp4` | Antonia – LIVE @ GALAXIA Festival / NIBIRU 2026 (FULL), `https://www.youtube.com/watch?v=JuPk9VTSpcU` (1080p) |
| `marabou-1080.mp4` | Antonia – Marabou (Official Video), `https://www.youtube.com/watch?v=ryxd76dYMlA` (1080p) |
| `matame-1080.mp4` | Antonia – Mátame (Official Video), `https://www.youtube.com/watch?v=liezUtYiVc4` (1080p) |
| `gresesc-1080.mp4` | Antonia – Greșesc (Official Video), `https://www.youtube.com/watch?v=Ja2PEFD6t-c` (1080p) |

```bash
yt-dlp --js-runtimes node -S "vcodec:h264,res:1080,acodec:m4a" -f "bv*+ba/b" --merge-output-format mp4 -o levitate-1080.mp4 <link>
```
(Material de la terți, doar pentru demo intern; repo-ul trebuie să rămână privat.)

```bash
npm run dev        # http://localhost:3000
```
- Fani: `/antonia` → Clip Studio. Zona Global: `/global` (contul demo din `src/lib/staffAuth.ts`; schimbați parola
  înainte de orice folosire reală).
- Procesarea unui video nou rulează local (`ai-clipper/pipeline/ingest.py`): un podcast de 1 h ≈ 14 minute.
