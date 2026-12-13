# Nova · HackStage 2026

**Fanii își monetizează pasiunea, iar artiștii câștigă vizualizări.**

Pe Nova, fanii își aleg artiștii Global Records, fac clipuri din material oficial și le postează pe TikTok, Instagram sau YouTube Shorts. Fiecare clip care trece de 1.000 de vizualizări aduce puncte, pe care le pot schimba pe bilete, credit în magazinul Global sau un listening party cu artistul. Echipa Global aprobă clipurile și urmărește campania din aceeași aplicație.

## Ce face

**Pentru fani** (demo: Antonia)
- **Pass**: puncte, statut de membru, ștampile de la concerte.
- **Artist**: postări, mesaje vocale și video de la artist, sondaje, Q&A live, chat. Membrii (18 lei/lună) văd tot.
- **Clip Studio**: alegi un moment din material oficial (videoclip, concert, podcast), îl tai, pui text și versuri, descarci clipul vertical și îl postezi cu codul tău. Momentele sunt propuse de AI. Peste 1.000 de vizualizări, clipul aduce puncte.
- **Recompense**: credit în magazinul Global, bilete de o zi la Nibiru, piese ascultate cu 48 de ore înainte, postere semnate, bilete la concert, listening party la label.
- **Dropuri**: lansări, turnee, merch, cu pre-sale pentru membri.

**Pentru label** (Global Records)
- Materialul pentru clipperi: încarci un video, AI-ul propune momentele, echipa le aprobă.
- Aprobarea clipurilor fanilor, campania de puncte, cifrele.

## Unde e AI-ul

`ai-clipper/` ia un video lung, îl transcrie local (Whisper) și trimite transcrierea la Claude, care alege momentele bune de clip, cu etichetă, motiv și scor. Rezultatul intră în aplicație ca material pentru Clip Studio. Detalii și costuri în [ai-clipper/README.md](ai-clipper/README.md).

## Structura

| Folder | Ce e |
|---|---|
| [`rehearsal/`](rehearsal/) | Aplicația Nova: Next.js 16, TypeScript, Tailwind, Postgres (PGlite local) |
| [`ai-clipper/`](ai-clipper/) | Pipeline-ul AI: transcriere, alegerea momentelor, randarea clipurilor |
| [`docs/`](docs/) | Research, idei, pitch și răspunsuri pentru juriu |

## Cum rulezi

```bash
cd rehearsal
npm install
cp .env.example .env.local   # completează STAFF_SESSION_SECRET cu orice text lung
npm run dev                  # http://localhost:3000
```

- Cont de fan demo: orice număr de telefon, codul `0000`.
- Video-urile sursă mari (concertul, podcastul) nu sunt în git. Cum le descarci: [DESIGN-LAB-SETUP.md](DESIGN-LAB-SETUP.md). Fără ele, Clip Studio arată doar videoclipul, care e în git.
- Testul de acceptanță (31 de pași prin tot fluxul): `npm run loop`.
