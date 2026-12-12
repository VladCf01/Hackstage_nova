# Import din AI clipper în aplicație

Cum ajung momentele alese de `ai-clipper/` la fani, fără `psql` sau scripturi.

## Pași
1. **Rulezi tool-ul** din `ai-clipper/` (vezi README-ul lui). Ieșirea e `manifest.json`, sau `moments-<slug>.json` dacă te oprești la pasul 3.
2. **Pui video-ul sursă** (video-ul lung, nu clipurile) în `rehearsal/public/material/`. Exemplu: `rehearsal/public/material/dabravo-82.mp4`.
   - Fișierele `dabravo-*` sunt în `.gitignore`: e material terț, deci **nu-l urca pe GitHub**.
   - Pentru demo ajunge 480p: fanii taie din el în browser.
3. **Pe `/staff` → Material → „Import din AI clipper”:**
   - alegi fișierul JSON și vezi ce conține (titlu, câte momente, durata sursei);
   - scrii calea video-ului, de exemplu `/material/dabravo-82.mp4`. Dacă fișierul lipsește, apare un avertisment galben;
   - apeși **Importă**.
4. **Pe `/staff` → Approval queue → Pending kits:**
   - fiecare moment are scorul AI (`AI 93`) și motivul;
   - **Șterge** ce nu se potrivește cu artistul. AI-ul nu are încă reguli de brand safety și poate propune subiecte sensibile;
   - apoi **Approve**.
5. **Fanii** văd materialul în Clip Studio, cu „Momente alese de AI”, și taie clipuri din momentele rămase.

## Ce face importul
- Creează un kit `pending`, cu `source = 'ai'`. Fanii nu-l văd până la Approve.
- Momentele sunt sortate după scor, cel mai bun primul. Fiecare păstrează `ai_score` și `ai_why`.
- **Tipul kit-ului:** `podcast`/`interview` → `bts`, `music_video` → `song`, `concert` → `concert`. E aceeași mapare ca în `ai-clipper/pipeline/to_app_sql.py`.
- **Refuză și nu scrie nimic** dacă:
  - JSON-ul e greșit;
  - un moment nu are titlu;
  - un moment iese din durata sursei;
  - lipsește video-ul;
  - același manifest e deja importat pe același video. Asta te protejează de un dublu-click pe scenă.

## Cod
- **Logica:** `rehearsal/src/lib/ai-import.ts`.
- **API:** `POST /api/staff/kits/import`, cu body `{ manifest, videoUrl, orientation? }`.
- **Interfața staff:** `AiImport` și `MomentRows` în `rehearsal/src/app/staff/page.tsx`.
- **Test:** `npm run ai-import-check`, rulat din `rehearsal/`, importă sample-ul real din `ai-clipper/samples/antonia-dabravo/`.
