# Goluri în industrie și cum le-am rezolva

Sinteză a research-ului din [research/aplicatii-fani.md](research/aplicatii-fani.md) și [research/aplicatii-festivaluri.md](research/aplicatii-festivaluri.md), raportată la ideile din [idei.md](idei.md) și la contextul HACKSTAGE din [hackstage_Info+extra.md](hackstage_Info+extra.md). Toate afirmațiile despre aplicații au sursă în fișierele de research; ce e judecata noastră e scris ca atare.

---

## 1. Golurile și problemele, pe segmente

### A. Fani

| # | Problema (din research și recenzii) | Dovezi | Unde am concura și cum am rezolva |
|---|---|---|---|
| A1 | **Spam și notificări fără control.** Fanii vor alerte, dar primesc e-mailuri zilnice după dezabonare, notificări „all or nothing”, STOP care nu funcționează. | Bandsintown Trustpilot 1,7; Songkick 1,4; Laylo 2,2 (91% 1 stea), toate pe spam și notificări. | Notificări explicabile și granulare per artist și per tip (lansare / concert / merch), cu frecvență maximă setată de fan. **AI:** un model decide *dacă* merită trimisă o notificare (scor de relevanță pe istoricul fanului), nu doar *când*; fanul vede motivul („pentru că ai ascultat X de 20 de ori luna asta”). |
| A2 | **Notificările vin prea târziu sau cu date greșite.** Alerte după sold-out, concerte false, artiști confundați. | Songkick „Notifications arrive after tickets sell out”, concert fals Jethro Tull; Bandsintown „wrong artist disasters weekly”. | Datele vin direct de la label / organizator (sursă primară), nu agregate de pe web. Pentru un label e trivial: ei știu lansările și concertele înainte de toți. **AI:** verificare automată a duplicatelor și a inconsistențelor între surse. |
| A3 | **Un app de fani fără masă critică moare.** Comunități goale, gamificare neînțeleasă, app neactualizat. | Fave: „the communities are just dead… no posts for months”, 10K+ instalări, neactualizat de 16 luni. | Produsul trebuie să aibă valoare pentru **un singur utilizator din prima zi**, fără să depindă de alți fani: conținut, remindere, clipuri personale. Comunitatea e bonus, nu nucleu. |
| A4 | **Fanul nu poate face nimic pentru artist în afară de ascultat și cumpărat.** Platformele tratează fanul ca „end of the value chain”. | Fave repoziționare 2026; Spotify: 2% superfani fac 18% din stream-uri și 50% din merch; Levellr/Fred again..: fanii activați devin gazde de evenimente. | Dă fanului instrumente de **distribuție**: clipuri gata de postat cu piesa artistului, challenge-uri, recap-uri. **AI:** generare automată de clipuri UGC-style personalizate (direct challenge-ul „Jackpot”). |
| A5 | **Traducere și moderare slabe la scară.** Cele mai frecvente reclamații la Weverse. | „Translations aren't anywhere near correct”, moderare „non-existent”. | Pentru România e mai puțin critic, dar la Beach, Please! sunt 30.000 de străini. **AI:** traducere RO/EN nativă în app, moderare automată a comentariilor. |
| A6 | **Date personale transferate fără consimțământ real.** | Songkick → Suno: „Reddit revolt”, utilizatori care șterg aplicația. | Transparență și control asupra datelor ca promisiune de produs; opt-in explicit pentru orice funcție AI pe datele fanului (așa cum WMG cere opt-in pentru artiști). |

### B. Artiști

| # | Problema | Dovezi | Unde am concura și cum am rezolva |
|---|---|---|---|
| B1 | **Conținutul pentru TikTok/Instagram e scump și lent.** Un artist are nevoie de zeci de clipuri per piesă, în formate diferite. | HACKSTAGE „Jackpot”: „UGC-style videos for artists and their songs, made automatically”; Laylo UGC Agent cere fanilor fișierele originale. | **AI:** pipeline care din piesă + lyrics + imagini/clip oficial generează automat variante verticale (lyric video, hook de 15s, template de trend), cu caption și hashtag-uri generate. Artistul aprobă, fanul personalizează și postează. |
| B2 | **Instrumentele de activare a fanilor sunt doar pentru artiștii mari.** | Spotify Countdown Pages prag 5.000 ascultători activi; Fans First operat manual de Spotify; Reserved doar Premium. | Un label mediu (50 artiști pe roster, 700 lansări/an la Global Records) poate oferi aceste funcții tuturor artiștilor săi dintr-un singur loc: countdown, presave, acces prioritar la bilete. |
| B3 | **Artistul nu știe cine îi sunt superfanii.** | Fave FanFinder (interogare în limbaj natural peste date de fani) a fost singura încercare, abandonată. | **AI:** segmentare în limbaj natural pentru echipa artistului („fanii din Cluj care au ascultat ultimele 3 lansări și n-au fost la niciun concert”), peste datele first-party ale label-ului. |

### C. Festivaluri și evenimente live

| # | Problema | Dovezi | Unde am concura și cum am rezolva |
|---|---|---|---|
| C1 | **Aplicațiile nu merg fără internet, exact acolo unde nu e semnal.** | UNTOLD „needs a constant internet connection”, Primavera „Who releases a festival app without the ability to cache the data?”, Rolling Loud „service stops working after 3 or 4 PM”. Glastonbury e singura cu offline și are cea mai bună adopție (250K+ descărcări la 210K participanți). | Offline-first: program, hartă, favorite, remindere locale, toate pe telefon. Nu e AI, dar e condiția ca orice altceva să conteze. |
| C2 | **Programul personal se șterge, set times greșite, artiști care nu apar fără update.** | Coachella „delete my whole schedule Saturday night”, Rolling Loud „still on last years line ups”, Glastonbury „tap on an act… it just deletes”, Beach, Please! remindere „scheduled wrongly” până în nov. 2026. | Remindere locale robuste (nucleul ideii lui Vlad), confirmare la ștergere, sincronizare cu schimbările organizatorului. **AI:** rezolvarea conflictelor de program („X și Y se suprapun; pe baza a ce asculți, mergi la X și prinzi ultimele 20 min din Y”). |
| C3 | **Nimeni nu răspunde la întrebările reale de festival.** Unde e toaleta fără coadă, cât fac până la scena 2, când cântă X și cum ajung. | Zero AI vizibil în toate aplicațiile de festival; Coachella Livestream cu Gemini e singura excepție (planificare program). Primavera: utilizatorii cer cifre de capacitate pe scene. | **AI:** asistent conversațional RO/EN peste hartă, program, anunțuri și FAQ-ul organizatorului, cu răspunsuri care includ ruta pe hartă și timpul. |
| C4 | **Cashless și refund opace, top-up care pică la vârf.** | UNTOLD taxă refund 10 lei + minim 15; Sziget 700 HUF/top-up, „bani indisponibili o noapte”; Neversea Kapital „1,5 ore să încarc bani”; Electric Castle cashless ascuns în UI. | Nu e zona noastră în 24h (necesită integrare cu furnizorul de brățări), dar e un argument de pitch: transparența soldului și a comisioanelor în app. |
| C5 | **Două aplicații pentru același loc / același eveniment.** | Tomorrowland (Belgium + OWR), Primavera (ghid + AccessTicket), **Beach, Please! + NIBIRU**. | Un singur app pentru Nibiru tot sezonul (16 iul.–30 aug. + festival), cu lineup, hartă, evenimente, remindere. Rezolvă și adopția: nu mai e „app de 5 zile”. |
| C6 | **Fără prieteni.** Nu-ți vezi grupul pe hartă, nu ai planner comun. | Cereri repetate la Tomorrowland, Electric Castle, Sziget; Glastonbury 115.000+ prieteni conectați, 67.000+ partajări live de locație. | Friend-finder pe hartă + planner partajat. Nu e AI, dar e cel mai cerut lucru în recenzii. |
| C7 | **Adopție slabă: aplicațiile nu sunt „must-have”.** | Beach, Please! 10K+ Android la 600K participanți; Electric Castle 10K+ la 262K. | Un motiv de instalare (Rolling Loud: set times doar în app; Coachella: brățara se activează doar în app) + un motiv de păstrat (recap personal, conținut year-round). |

### D. Case de discuri

| # | Problema | Dovezi | Unde am concura și cum am rezolva |
|---|---|---|---|
| D1 | **Label-urile nu au niciun canal direct cu fanii.** Tot traficul merge la Spotify / YouTube / TikTok, care dețin datele. | Global Records: fără app, fără newsletter pe site, fără fan club; app-uri INNA și Carla's Dreams din 2018–2019, delistate. Atlantic/WMG: „superfan app” în beta de 2+ ani, fără lansare; Songkick și EMP vândute. | Exact golul din ideea lui Gotzi, la co-organizatorul principal al hackathonului. Un app de label care agregă toți artiștii, cu date first-party despre fani. |
| D2 | **Label-ul nu poate măsura reach-ul generat de fani.** | Laylo UGC Agent există tocmai pentru a recupera conținutul făcut de fani; Levellr vinde analiză de comunitate la Atlantic. | **AI + date:** clipurile generate în app poartă un identificator; label-ul vede câte au fost postate, unde, cu ce reach. „More reach, more views, more engagement” devine măsurabil. |
| D3 | **Protecția artiștilor față de AI.** | Ștefan Lucian (MBW 2026): „provocarea reală e să protejăm artiștii, identitatea și IP-ul lor”; WMG–Suno: opt-in explicit. | Orice generare AI pornește doar de la materiale oficiale furnizate de label (piesă, clip, imagini aprobate), fără voci sintetice sau imitații. Asta e un argument de încredere în fața a 3 jurați din Global Records Group. |

---

## 2. Top 3 lucruri de preluat din aplicațiile existente

1. **Offline-first + remindere locale robuste (Glastonbury).** Singura aplicație de festival cu adopție peste 100% a participanților e cea care merge fără semnal și nu-ți pierde programul. Orice facem în zona Live & Festivals pornește de aici. Cost mic, impact mare la demo („scoatem telefonul din rețea și tot merge”).
2. **Asistent AI cu RAG pe conținut propriu (Weverse AI pe Gemini).** Răspunde la întrebări reale cu date reale (prețuri, stoc, timestamp în video). E singurul exemplu de AI generativ în zona de fani care face ceva util, nu un gimmick. Aplicabil identic la un label (lansări, concerte, bilete) sau la un festival (program, hartă, FAQ).
3. **Recap-ul personal ca motor viral (Glastonbury „My Highlights”, Spotify Wrapped multiplayer, aftermovie personalizat Electric Castle și Sziget).** Conținut generat automat despre *tine*, gata de postat, care aduce utilizatori noi fără buget de marketing. Se leagă direct de „Jackpot”: recap-ul poate fi construit în jurul piesei artistului.

Mențiuni: „drop”-ul ca unitate de produs (Laylo), set times exclusiv în app ca motiv de instalare (Rolling Loud), widget + Live Activities (Coachella), planner partajat cu prietenii (Glastonbury).

---

## 3. Ce idee pare cea mai bună pentru HACKSTAGE și de ce

**Recomandare: ideea lui Gotzi (app pentru fanii Global Records), reconstruită în jurul challenge-ului „Jackpot”.** Concret: un app de fani al label-ului în care nucleul AI e generarea automată de clipuri UGC-style personalizate pentru fiecare fan, pe piesele artiștilor Global Records, gata de postat pe TikTok/Instagram, iar label-ul vede reach-ul generat. În jur: lansări, concerte, remindere, acces prioritar, toate din sursa primară (label-ul).

**De ce această idee, și nu celelalte:**

1. **Golul e confirmat și e al organizatorului principal.** Global Records nu are nimic pentru fani (D1). Atlantic/WMG, cu resurse de ordine de mărime mai mari, n-au reușit să lanseze în 2 ani. Nu trebuie să convingem juriul că problema există; 3 jurați o trăiesc zilnic (Ștefan Lucian, Alexandra Crăciunescu, The Motans).
2. **Se potrivește cuvânt cu cuvânt cu challenge-ul.** Fans & Audience: „More reach, more views, more engagement.” Clipurile postate de fani sunt reach, views și engagement măsurabile (D2). Și acoperă explicit „Jackpot”, pe care organizatorii l-au evidențiat separat cu „Bring as many ideas here as you can”.
3. **AI-ul e nucleul, nu un adaos.** La ideea de festival, AI-ul e un strat peste funcții commodity (lineup, hartă, remindere există în toate cele 10 aplicații analizate). Aici, fără AI produsul nu există. Contează pentru 3 jurați de la Bible Chat (CEO, CTO, CCO), care au construit un produs AI real cu 40 M utilizatori, și pentru Dan Oros (Google, AI Advisor).
4. **Evită lecția Fave.** Funcționează pentru un singur fan din prima zi (A3): deschizi app-ul, alegi piesa, primești clipul. Nu depinde de comunitate.
5. **Demo-ul live e puternic.** Pe scenă: un jurat alege o piesă din catalog, în 30 de secunde apare clipul personalizat, se postează. E genul de demo care se ține minte la 15.000 € premii și jurizare „pe loc”.
6. **Fezabil în 24 h cu cod scris la hackathon.** Compoziție de clipuri din template-uri (lyrics sincronizate, imagini și clipuri oficiale, hook-ul piesei) + LLM pentru caption, hashtag-uri și alegerea momentului din piesă. Nu generare video de la zero, care e scumpă și nesigură. Catalogul Global Records e public pe Spotify/YouTube pentru demo; organizatorii pot da materiale.
7. **Răspunde temerilor label-ului față de AI (D3).** Totul pornește de la materiale oficiale, fără voci sintetice. „Protejăm artiștii” e chiar discursul lui Ștefan Lucian.

**Riscuri și cum le gestionăm:**
- **Jackpot va fi aglomerat.** Probabil multe echipe merg acolo. Diferențierea noastră: nu facem „un tool care generează clipuri pentru artist” (asta vor face toți), facem **fanul distribuitor**, cu buclă de măsurare pentru label. E Fans & Audience cu Jackpot înăuntru, nu Jackpot pur.
- **Drepturi asupra muzicii.** La demo folosim doar conținut public al artiștilor Global Records și spunem explicit că în producție label-ul furnizează materialele. Co-organizatorul e chiar deținătorul drepturilor.
- **Calitatea clipurilor în 24 h.** Template-uri bune, puține și testate, mai degrabă decât generare liberă. Un clip bun bate zece mediocre.
- **„De ce nu Instagram?”** Pentru că Instagram nu știe ce ascultă fanul, nu are catalogul label-ului, nu generează clipul și nu dă label-ului datele. Noi avem toate patru.

**Ideea lui Vlad (festival) ca a doua opțiune.** E solidă și golul la Beach, Please! e real (C1, C2, C5, C7: 10K+ instalări la 600K participanți, remindere stricate până în nov. 2026, două aplicații pentru Nibiru). Dar funcțiile de bază sunt commodity în toate cele 10 aplicații analizate, AI-ul ar fi un asistent peste ele, iar festivalul e în iulie, deci produsul n-ar fi folosit curând. Dacă echipa o preferă, versiunea cu cele mai mari șanse e: **un singur app pentru Nibiru tot sezonul**, offline-first, cu asistent AI RO/EN peste hartă și program, planner cu rezolvarea conflictelor și recap personal generat la final (legătura cu Jackpot). Andrei Șelaru și Mihai Ionică (web developer Nibiru / Beach, Please!) sunt în juriu; de aflat dacă Ionică a construit app-ul actual, pentru că pitch-ul trebuie formulat ca „următoarea versiune”, nu ca înlocuire.

**Wishlist (Petre):** nu poate fi evaluată până nu e detaliată.

**De decis în echipă, înainte de aplicare (termen 7 decembrie 23:59):** care idee, ce challenge bifăm în formular, și textul „Your idea” de minim 100 de caractere, în care trebuie să apară explicit cine e utilizatorul și ce face AI-ul.
