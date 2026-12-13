# Nova · HackStage 2026

**Fanii își monetizează pasiunea, iar artiștii câștigă vizualizări.**

Pe Nova, fanii își aleg artiștii Global Records, fac clipuri din material oficial și le postează pe TikTok, Instagram sau YouTube Shorts. Fiecare clip care trece de 1.000 de vizualizări aduce puncte, pe care le pot schimba pe bilete, credit în magazinul Global sau un listening party cu artistul. Echipa Global urcă materialul, aprobă clipurile și urmărește campania din aceeași aplicație.

## Ce face

**Pentru fani** (demo: Antonia)
- **Alege artistul**: fiecare artist are spațiul lui în aplicație. Urmăritul e gratuit.
- **Pass**: puncte, statut de membru, ștampile de la concerte.
- **Artist**: postări, mesaje vocale și video de la artist, sondaje, Q&A live, chat. Membrii (18 lei/lună) văd tot.
- **Clip Studio**: alegi un material oficial (videoclip, concert, podcast) și unul dintre momentele propuse de AI, sau îți tai singur intervalul. Pui text și unul din 14 stiluri de subtitrare, vezi preview cu sunet, descarci clipul vertical (1080×1920) și îl postezi cu codul tău personal. Peste 1.000 de vizualizări, clipul aduce puncte.
- **Recompense**: credit în magazinul Global, bilete de o zi la Nibiru, piese ascultate cu 48 de ore înainte, postere semnate, bilete la concert, listening party la label, o lună de membru.
- **Dropuri**: lansări, turnee, merch, cu pre-sale pentru membri.

**Pentru label** (Global Records, contul demo `global10` / `0000`)
- **Material pentru clipperi**: urci un fișier sau lipești orice link. Sistemul face singur transcrierea, analiza de volum, încadrarea verticală și momentele; un podcast de o oră e gata în circa 14 minute. Echipa ascultă momentele, cere altele („Alege din nou cu AI”) și publică materialul în Clip Studio.
- **Aprobări și campanie**: aprobarea clipurilor fanilor (cu preview), pool-ul de puncte, vizualizări, clipuri, fani și costul la 1.000 de vizualizări. Tot de aici: postări ca artistul, sondaje, Q&A, alerte pentru dropuri, stocul recompenselor și listening party.
- **Puncte bonus pe artist**: din Acasă, echipa Global alege unul sau mai mulți artiști și un bonus între ×1,25 și ×5, cu dată de final dacă vrea. Se înmulțesc doar punctele din vizualizări, pentru clipurile trimise cât bonusul e pornit; fanii văd bonusul în aplicație, iar bugetul campaniei rămâne același.

## Unde e AI-ul

Un video lung devine clipuri gata de postat, fără editor:

1. **Transcriere** cuvânt cu cuvânt, local (Whisper), plus volumul pe intervale scurte.
2. **Claude alege momentele** după tipul materialului, apoi le verifică a doua oară cu contextul din jur:
   - **podcast**: povești, momente amuzante, emoționale sau inspiraționale ale artistului; clipul începe cu întrebarea gazdei când e nevoie și se termină pe o idee încheiată (până la 90 s);
   - **videoclip**: variante scurte, medii și lungi pentru fiecare parte bună, refrene întregi, intro-uri care urcă până în refren (până la 75 s);
   - **concert**: refrenele cântate cu publicul, momentele de hype până scade energia, ce spune artistul (până la 90 s).
3. **Versurile reale**: la piese, sistemul caută singur versurile sincronizate (LRCLIB) și le aliniază pe voce. Din ele iese harta piesei (strofe, refrene), așa că marginile clipurilor sunt aceleași la fiecare rulare, iar subtitrările sunt corecte, inclusiv versurile care nu sunt în engleză. Fără versuri găsite, rămâne transcrierea.
4. **Reguli în cod**: niciun clip nu începe sau nu se termină în mijlocul unui cuvânt sau al unei fraze, fiecare are fade audio la margini, iar imaginea rămâne mereu verticală: urmărește fața, iar la concert rămâne pe artist sau pe centrul scenei. Încadrarea automată nu folosește fundal blurat.

Dacă un videoclip e urcat din greșeală ca podcast, sistemul îl recunoaște după versurile care se repetă și îl tratează ca videoclip.

Claude rulează prin Claude Code (abonamentul Claude de pe laptop) sau prin API, dacă e setat `ANTHROPIC_API_KEY`. Pipeline-ul complet și costurile: [ai-clipper/README.md](ai-clipper/README.md).

## Structura

| Folder | Ce e |
|---|---|
| [`rehearsal/`](rehearsal/) | Aplicația Nova: Next.js 16, TypeScript, Tailwind, Postgres (PGlite local) |
| [`ai-clipper/`](ai-clipper/) | Pipeline-ul AI: transcriere, analiză, încadrare, alegerea momentelor, randarea clipurilor |
| [`docs/`](docs/) | Research, idei, pitch și răspunsuri pentru juriu |

Logica de clipping din aplicație: `rehearsal/src/lib/aiMoments.ts` (alegerea momentelor), `lyrics.ts` (versuri și harta piesei), `clipLength.ts` (durate pe format), `kindGuess.ts` (recunoașterea pieselor), `ingest.ts` (procesarea materialului urcat).

## Cum rulezi

```bash
cd rehearsal
npm install
cp .env.example .env.local   # completează STAFF_SESSION_SECRET cu orice text lung
npm run dev                  # http://localhost:3000
```

- Cont de fan demo: orice număr de telefon, codul `0000`. Zona Global: `/global`, contul `global10` / `0000`.
- AI-ul folosește Claude Code de pe laptop (logat cu contul Claude) sau `ANTHROPIC_API_KEY` din `.env.local`.
- Procesarea materialului urcat cere `ffmpeg` și dependențele din `ai-clipper/requirements.txt` (vezi [ai-clipper/README.md](ai-clipper/README.md)).
- Video-urile sursă mari (concertul, podcastul, videoclipul la 1080p) nu sunt în git. Cum le descarci: [DESIGN-LAB-SETUP.md](DESIGN-LAB-SETUP.md).
- Testul de acceptanță (33 de pași prin tot fluxul): `npm run loop`.
