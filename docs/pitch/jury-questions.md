# Întrebări probabile de la juriu

Parte din [pitch](README.md). Editați liber: completați răspunsurile, schimbați stările.

Juriul: Global Records (label + artiști), Selly (content), dev-ul de la Nibiru, 3 oameni de la Bible Chat (cumpără reclame în volum).
Demo-ul rulează **doar pe laptop**. Legendă: ✅ avem răspuns · ⚠️ avem jumătate · ❌ lipsește.

## Produs

| Întrebare | Stare | Răspuns scurt |
|---|---|---|
| **Unde e AI-ul?** (obligatoriu) | ⚠️ merge, lipsește video-ul sursă | Claude ascultă un video lung (podcast de 1 h: ~35 s, ~0,14 $) și alege momentele bune, cu scor și motiv. Pe `/staff` → Material → „Import din AI clipper” intră în așteptare; echipa le vede cu scorul și motivul, le aprobă, iar fanii le primesc în Clip Studio („Momente alese de AI”). **Pentru demo trebuie podcastul la 480p** în `public/material/` (vezi [../ai-import.md](../ai-import.md)). |
| **Dacă AI-ul alege ceva nepotrivit pentru artist?** | ✅ | Nimic nu ajunge la fani fără om: importul intră în așteptare, echipa vede de ce a ales AI-ul fiecare moment, șterge ce nu se potrivește, apoi aprobă. Reguli automate de brand safety sunt planificate. |
| **De ce ar plăti un fan 18 lei?** | ✅ | Camera artistului: chat, sondaje, Q&A, coduri de pre-sale, drop-uri. Punctele vin separat, doar din clipuri. |
| **De ce ar face fanul clipuri?** | ✅ | Puncte pe vizualizări, schimbate pe recompense reale (poster semnat, bilete etc.). |
| **Cum știți că fanul chiar a postat, de pe contul lui?** | ✅ | Cod personal în descriere (SU + 4 caractere), contul trebuie să corespundă, staff-ul verifică codul. |
| **Cine verifică ce se postează?** | ✅ | Coada de aprobare, cu **Preview** pe clipul exact tăiat de fan. Moderarea chatului e planificată. |

## Bani (pentru label)

| Întrebare | Stare | Răspuns scurt |
|---|---|---|
| **Cât costă label-ul, cine plătește și ce primește?** | ✅ / ⚠️ | Label-ul finanțează un pool fix de puncte per campanie (2,3M). Ce primește: banda **Reach** din pagina staff (vizualizări totale, clipuri, fani, cost real la 1.000 de vizualizări). De pregătit: suma concretă în lei per campanie. |
| **De ce e mai bun decât reclamele plătite pe TikTok?** | ⚠️ | Avem costul nostru (0,2–1,3 lei / 1.000 vizualizări, **simulat**), dar **nu avem cifra de comparație**. Trebuie un CPM de reclamă în România **cu sursă**. Fără cifră inventată. |
| **Dacă un clip devine viral și golește bugetul?** | ✅ | Plată descrescătoare pe tranșe, plafon de 47.800 puncte per clip, pool-ul se închide la 80%. |

## Fraudă și reguli

| Întrebare | Stare | Răspuns scurt |
|---|---|---|
| **Vizualizări false / cumpărate?** | ⚠️ | Punctele se eliberează abia la ziua 7 și 28, cu plafon per clip. Detecția de boți e doar planificată. Pregătiți planul concret. |
| **Drepturi pe muzică și imagini?** | ✅ | Doar material oficial de la label, cu sunetul oficial. |
| **Minori?** | ⚠️ | Regula: 16+ cu acordul părinților. **Fanul din demo are 16 ani**, deci întrebarea e probabilă. |
| **Concursuri / giveaway-uri: e loterie plătită?** | ⚠️ | Trebuie o cale gratuită de participare. Încă deschis în documente. |
| **Datele fanilor (GDPR)?** | ⚠️ | Pregătiți ce date colectăm (telefon, oraș, vârstă) și de ce. |

## Tehnic

| Întrebare | Stare | Răspuns scurt |
|---|---|---|
| **E real sau mock?** | ✅ | Plata și vizualizările sunt simulate (marcate „mocked”). Restul (puncte, aprobare, recompense, coduri) e logică reală, cu test de 30 de pași. |
| **Cum se conectează la TikTok / Instagram?** | ⚠️ | Acum: link + cod verificat de staff. Planificat: API-urile platformelor pentru vizualizări. |
| **Scalează?** | ⚠️ | Postgres, aceeași logică; în demo rulează local. Pregătiți 1–2 fraze. |
| **Pot încerca jurații pe telefon?** | ✅ (decis) | Nu, demo doar pe laptop. Accesul public ar cere întâi protejarea paginii staff și a reset-ului (în [future-ideas.md](future-ideas.md)). |

## De făcut până la pitch
1. **AI-ul în demo:** legătura e făcută (branch `ai-import`); mai trebuie podcastul la 480p de la Andrei și o repetiție a fluxului import → aprobare → fan.
2. **O cifră de CPM cu sursă** pentru slide-ul „noi vs. reclame”.
3. **Răspunsuri pregătite** pentru boți, minori, giveaway, GDPR.
4. **Repetiție cap-coadă** pe build-ul de producție: clipul prezentatorului aprobat primul (setat „viral”), apoi +1 / +7 / +28 zile ca să crească cifrele.
