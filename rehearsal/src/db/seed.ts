import fs from "node:fs";
import path from "node:path";
import type { Db } from "./index";
import MATERIAL from "./material.json";
import { approveClip, submitClip } from "../lib/clips";
import {
  claimTicket, createFan, joinArtist, joinParty, notifyMe, postArtistMessage, postFanMessage,
} from "../lib/fans";
import { connectAccount, issueCaptionCode } from "../lib/material";
import { fastForward } from "../lib/points";
import { createPoll, vote } from "../lib/polls";
import { askQuestion, answerQuestion, startQa, upvote } from "../lib/qa";
import { redeem } from "../lib/rewards";
import { getNum } from "../lib/settings";
import { payTier } from "../lib/tiers";
import { applyViewReading } from "../lib/views";
import { AppError } from "../lib/errors";

/** Everything except fans: rules, artist, song, kits, pool, rewards, tickets, drops, party. */
const hasVideo = (f: string) => fs.existsSync(path.join(process.cwd(), "public", "material", `${f}.mp4`));

/**
 * Which long-form material this machine can serve. The 1080p sources are local files (not in git). Without them, a
 * source falls back to its 720p copy when that is here (same video, same timings): the music video's copy is in git,
 * the GalaXia set's (689 MB) is not, so it is only on machines that have it. Anything else is left out.
 * The loop test reads the same answer, so it passes on every machine.
 */
export function materialOnThisMachine() {
  const FALLBACK: Record<string, string> = { "levitate-1080": "levitate-videoclip", "galaxia-1080": "concert-galaxia" };
  const material = MATERIAL.flatMap((k) =>
    hasVideo(k.file) ? [k] : FALLBACK[k.file] && hasVideo(FALLBACK[k.file]) ? [{ ...k, file: FALLBACK[k.file] }] : []);
  return { material, missingLong: material.length < MATERIAL.length };
}

/** The older placeholder kits that ship in git; seeded only when a long source is missing. */
export function placeholderKits() {
  const OLD: { title: string; kind: string; file: string; dur: number; orient: string; captions: string[]; moments: [number, number, string][] }[] = [
    { title: "Din studio: Levitate", kind: "studio", file: "studio-levitate", dur: 60, orient: "landscape",
      captions: ["Așa s-a născut Levitate", "Levitate pe repeat, cine mai e?", "Din studio, fără filtre #AntoniaLevitate"],
      moments: [[10, 24, "Prima trecere"], [28, 44, "Refrenul în cabină"], [48, 58, "Ultima repriză"]] },
    { title: "Backstage la GalaXia", kind: "bts", file: "backstage", dur: 45, orient: "portrait",
      captions: ["Ce nu se vede de pe scenă", "Backstage cu Antonia 🔥", "Cele cinci minute dinainte #AntoniaLevitate"],
      moments: [[4, 18, "Pregătirea"], [26, 42, "Drumul spre scenă"]] },
  ];
  return OLD.filter((o) => hasVideo(o.file));
}

export async function seedCore(db: Db) {
  await db.tx(async (t) => {
    const rules: [string, number, string][] = [
      ["clip_bonus", 300, "Clip reached the view threshold"],
    ];
    for (const [a, p, n] of rules) await t.query("insert into earning_rules values ($1,$2,$3)", [a, p, n]);

    // points per 1,000 total views of one clip; nothing above the last band
    const bands: [number, number, number][] = [[0, 10000, 500], [10000, 100000, 250], [100000, 500000, 50]];
    for (const [f, to, r] of bands) await t.query("insert into view_bands values ($1,$2,$3)", [f, to, r]);

    const settings: [string, string][] = [
      ["tier_price_lei", "18"], ["clip_min_views", "1000"],
      ["max_clips_per_kit", "4"], ["pool_close_pct", "80"], ["login_code", "0000"],
      // extras so that no number lives in code
      ["view_release_stages", "7,28"], ["tier_paid_months", "1"], ["party_window_min", "60"],
      ["clip_min_s", "7"], ["clip_max_s", "60"], ["caption_check", "demo"], ["sim_day", "0"],
      ["leaderboard_size", "20"], ["dashboard_top_n", "10"], ["messages_page_size", "50"], ["points_per_leu", "100"],
    ];
    for (const [k, v] of settings) await t.query("insert into settings values ($1,$2)", [k, v]);

    const artist = (await t.one<{ id: number }>(
      "insert into artists (slug,name,tagline,image_url,room_open) values ('antonia','Antonia','pop','/artists/antonia.jpg',true) returning id",
    ))!;
    // The rest of the roster: the artists Global Records names first on its own artists page; rooms not open yet.
    const roster: [string, string, string][] = [
      ["inna", "INNA", "dance-pop"],
      ["carlas-dreams", "Carla's Dreams", "pop"],
      ["the-motans", "The Motans", "pop"],
      ["irina-rimes", "Irina Rimes", "pop"],
      ["minelli", "Minelli", "pop"],
      ["alina-eremia", "Alina Eremia", "pop"],
      ["gran-error", "Gran Error", "producători"],
      ["sickotoy", "SICKOTOY", "producător · DJ"],
    ];
    for (const [slug, name, tagline] of roster) {
      await t.query("insert into artists (slug,name,tagline,image_url,room_open) values ($1,$2,$3,$4,false)", [slug, name, tagline, `/artists/${slug}.jpg`]);
    }
    const song = (await t.one<{ id: number }>(
      "insert into songs (artist_id,title,hook_start_s,length_s) values ($1,'Levitate',47,134) returning id",
      [artist.id],
    ))!;
    await t.query(
      "insert into pools (artist_id,name,sponsor_name,budget_points) values ($1,'Lansare Levitate','Label (mock)',2300000)",
      [artist.id],
    );

    // Kits are SOURCE MATERIAL: three long-form videos at 1080p (music video, podcast, concert), with the moments
    // the ai-clipper pipeline picked (src/db/material.json, built by pipeline/build_app_material.py). The videos are
    // local files (not in git); words / reframe / energy are precomputed next to them (kits.assets).
    const SOUND = "https://www.tiktok.com/search?q=Antonia%20Levitate";
    const lyricsOld = ["♪ Levitate · Gran Error x Antonia"];
    const { material, missingLong } = materialOnThisMachine();
    for (const k of material) {
      const kit = (await t.one<{ id: number }>(
        `insert into kits (artist_id,song_id,title,hook_label,video_url,caption_options,lyric_options,status,
                           kind,duration_s,orientation,sound_url,hashtag,poster_url,assets)
         values ($1,$2,$3,$3,$4,$5::jsonb,$6::jsonb,'approved',$7,$8,'landscape',$9,'#AntoniaLevitate',$10,$11) returning id`,
        [artist.id, song.id, k.title, `/material/${k.file}.mp4`, JSON.stringify(k.captions), JSON.stringify(lyricsOld),
          k.kind, k.dur, SOUND, `${k.assets}.jpg`, k.assets],
      ))!;
      let sort = 0;
      for (const m of k.moments) {
        await t.query("insert into kit_moments (kit_id,start_s,end_s,label,lyric,sort,kind,why,score,layout) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
          [kit.id, m.start, m.end, m.label, m.lyric, sort++, m.kind, m.why, m.score, m.layout]);
      }
    }
    if (missingLong) {
      // a long source is not on this machine: keep the placeholder material that ships in git
      for (const k of placeholderKits()) {
        const kit = (await t.one<{ id: number }>(
          `insert into kits (artist_id,song_id,title,hook_label,video_url,caption_options,lyric_options,status,
                             kind,duration_s,orientation,sound_url,hashtag,poster_url)
           values ($1,$2,$3,$3,$4,$5::jsonb,$6::jsonb,'approved',$7,$8,$9,$10,'#AntoniaLevitate',$11) returning id`,
          [artist.id, song.id, k.title, `/material/${k.file}.mp4`, JSON.stringify(k.captions), JSON.stringify(lyricsOld),
            k.kind, k.dur, k.orient, SOUND, `/material/${k.file}.jpg`],
        ))!;
        let sort = 0;
        for (const [st, en, label] of k.moments) {
          await t.query("insert into kit_moments (kit_id,start_s,end_s,label,sort) values ($1,$2,$3,$4,$5)", [kit.id, st, en, label, sort++]);
        }
      }
    }

    // One short code per event, shared by everyone who was there (each fan claims it once). The date is shown on the stamp.
    const events: [string, string, string][] = [
      ["BP25", "Beach, Please! 2025", "2025-07-09"],
      ["BP26", "Beach, Please! 2026", "2026-07-08"],
      ["GALAXIA26", "Antonia · GalaXia", "2026-07-18"],
      ["NIBIRU26", "Antonia · Nibiru Center Stage", "2026-08-23"],
    ];
    for (const [code, name, date] of events) {
      await t.query("insert into tickets (code,event_name,artist_id,event_date) values ($1,$2,$3,$4::date)", [code, name, artist.id, date]);
    }

    const day = 24 * 3600 * 1000;
    const now = Date.now();
    // presale: ms from now when the members-only pre-sale opens (null = none); the tour pre-sale is open already
    const drops: [string, string, number, number | null][] = [
      ["release", "Single nou Antonia", 3 * day, null],
      ["tour", "Concert Antonia: data din București", 10 * day, -3600 * 1000],
      ["merch", "Merch drop: tricou ediție limitată", 21 * day, null],
    ];
    for (const [type, title, off, presale] of drops) {
      await t.query("insert into drops (artist_id,type,title,goes_live_at,presale_at) values ($1,$2,$3,$4::timestamptz,$5::timestamptz)", [
        artist.id, type, title, new Date(now + off).toISOString(), presale === null ? null : new Date(now + presale).toISOString(),
      ]);
    }
    // Rewards: points = face lei x points_per_leu (a setting). stock null = unlimited. Cost low/high = estimated real cost
    // of one unit to the label. Seeded after the drops because some rewards hang on a drop.
    const perLeu = await getNum(t, "points_per_leu");
    const dropOf = async (type: string) =>
      (await t.one<{ id: number }>("select id from drops where artist_id=$1 and type=$2 order by id limit 1", [artist.id, type]))!.id;
    const release = await dropOf("release");
    const tour = await dropOf("tour");
    const GOODS = "guess: goods cost 30-50% of price";
    const SHOW = "0 if the show is not sold out, face value if it is";
    const NOBODY = "no shelf price, priced by scarcity";
    const show = { date: "2027-03-14", venue: "București" };
    type R = {
      title: string; desc: string; face: number; stock: number | null; kind: string; shelf: string; low: number; high: number;
      note: string; drop?: number; event?: { date: string; venue: string }; limit?: number;
    };
    const rewards: R[] = [
      { title: "Piesa nouă, cu 48 de ore înainte", desc: "Asculți single-ul nou înaintea lansării", face: 8, stock: null, kind: "early_listen", shelf: "label", low: 0, high: 0, note: "no cash cost", drop: release, limit: 1 },
      { title: "O lună în cameră", desc: "O lună de membru în camera Antoniei", face: 18, stock: null, kind: "room_month", shelf: "label", low: 0, high: 0, note: "no cash cost; lost revenue only if the fan would have paid" },
      { title: "Credit în magazinul Global: 20 lei", desc: "Cod de reducere de 20 lei la shop.globalrecords.com", face: 20, stock: null, kind: "shop_credit", shelf: "label", low: 6, high: 10, note: GOODS },
      { title: "Credit în magazinul Global: 50 lei", desc: "Cod de reducere de 50 lei la shop.globalrecords.com", face: 50, stock: null, kind: "shop_credit", shelf: "label", low: 15, high: 25, note: GOODS },
      { title: "Credit în magazinul Global: 100 lei", desc: "Cod de reducere de 100 lei la shop.globalrecords.com", face: 100, stock: null, kind: "shop_credit", shelf: "label", low: 30, high: 50, note: GOODS },
      { title: "Bilet de o zi la Nibiru", desc: "O zi la un eveniment Nibiru, la alegere", face: 60, stock: 40, kind: "day_pass", shelf: "label", low: 0, high: 60, note: "0 if the day is not sold out, face value if it is" },
      { title: "Upgrade la festival: Beach, Please!", desc: "Upgrade de la General Access la GA Plus", face: 150, stock: 5, kind: "upgrade", shelf: "label", low: 0, high: 148, note: "0 if GA Plus is not sold out; EUR 29 price gap if it is; Beach, Please! is Selly's inventory" },
      { title: "Fotografie semnată", desc: "Fotografie semnată de Antonia, trimisă acasă", face: 30, stock: 100, kind: "signed", shelf: "artist", low: 5, high: 22, note: "guess: print 5, post 17" },
      { title: "Poster semnat", desc: "Poster semnat de Antonia, trimis acasă", face: 50, stock: 50, kind: "signed", shelf: "artist", low: 15, high: 30, note: "guess: print 15, post 15" },
      { title: "Tricou doar pentru clipperi", desc: "Tricou care nu se vinde în magazin, trimis acasă", face: 150, stock: 20, kind: "merch", shelf: "artist", low: 35, high: 55, note: "guess: small print run plus post" },
      { title: "Bilet la concert: București", desc: "Un bilet la concertul Antoniei din București", face: 120, stock: 20, kind: "ticket", shelf: "show", low: 0, high: 120, note: `${SHOW}; face price is invented`, drop: tour, event: show },
      { title: "Intrare înaintea publicului: București", desc: "Intri înaintea publicului la concertul din București", face: 40, stock: 50, kind: "access", shelf: "show", low: 0, high: 5, note: `door staff; fan needs own ticket; ${NOBODY}`, drop: tour, event: show },
      { title: "Loc la soundcheck: București", desc: "Asiști la soundcheck înainte de concertul din București", face: 120, stock: 8, kind: "access", shelf: "show", low: 0, high: 10, note: `staff on site; ${NOBODY}`, drop: tour, event: show },
      { title: "Guest list +1: București", desc: "Două locuri pe lista de invitați la concertul din București", face: 200, stock: 10, kind: "access", shelf: "show", low: 0, high: 240, note: "0 if the show is not sold out, two tickets' face value if it is", drop: tour, event: show },
      { title: "Listening party la Global, cu Antonia", desc: "Asculți piesa nouă la sediul Global, cu Antonia, înainte de lansare", face: 500, stock: 10, kind: "experience", shelf: "top", low: 30, high: 100, note: "guess: drinks and staff per head; artist's time not costed", drop: release, limit: 1 },
    ];
    for (const r of rewards) {
      await t.query(
        `insert into rewards (artist_id,title,description,cost_points,stock_total,stock_left,tier_only,kind,shelf,face_lei,
                              cost_low_lei,cost_high_lei,cost_note,drop_id,event_date,venue,per_fan_limit)
         values ($1,$2,$3,$4,$5,$5,false,$6,$7,$8,$9,$10,$11,$12,$13::date,$14,$15)`,
        [artist.id, r.title, r.desc, r.face * perLeu, r.stock, r.kind, r.shelf, r.face, r.low, r.high, r.note, r.drop ?? null,
          r.event?.date ?? null, r.event?.venue ?? null, r.limit ?? null],
      );
    }

    await t.query("insert into listening_parties (artist_id,song_id,starts_at) values ($1,$2,$3::timestamptz)", [
      artist.id, song.id, new Date(now + 2 * 60 * 1000).toISOString(),
    ]);
  });
}

const FANS: [string, string][] = [
  ["Andrei Popescu", "București"], ["Maria Ionescu", "București"], ["Alexandru Radu", "Cluj-Napoca"],
  ["Elena Dumitrescu", "Iași"], ["Ioana Stan", "Timișoara"], ["Mihai Georgescu", "București"],
  ["Daria Munteanu", "Constanța"], ["Stefan Constantin", "Brașov"], ["Teodora Marin", "Craiova"],
  ["Vlad Barbu", "Sibiu"], ["Ana Dinu", "Oradea"], ["Radu Stoica", "București"],
  ["Cristina Matei", "Cluj-Napoca"], ["Bogdan Pavel", "Iași"], ["Raluca Neagu", "Timișoara"],
  ["Paul Lazăr", "București"], ["Gabriela Toma", "Constanța"], ["Cătălin Moldovan", "Brașov"],
  ["Larisa Diaconu", "Craiova"], ["Sorin Oprea", "Sibiu"], ["Denisa Florea", "Oradea"],
  ["Tudor Ene", "București"], ["Bianca Voicu", "Cluj-Napoca"], ["Adrian Cristea", "Iași"],
  ["Miruna Preda", "București"], ["Lucian Anghel", "Timișoara"], ["Alina Sandu", "Constanța"],
  ["Ciprian Nistor", "Brașov"], ["Oana Tudor", "București"], ["Rareș Avram", "Cluj-Napoca"],
];

// small deterministic rng so the demo data is the same every reset
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

/** ~30 invented fans with history, built only through the real functions. Records are marked mocked. */
export async function seedDemo(db: Db) {
  const antonia = (await db.one<{ id: number }>("select id from artists where slug='antonia'"))!;
  const kits = await db.query<{ id: number; kind: string; caption_options: string[]; lyric_options: string[] }>(
    "select id, kind, caption_options, lyric_options from kits where status='approved' order by id",
  );
  const momentsOf = new Map<number, { id: number; start_s: string; end_s: string; lyric: string | null }[]>();
  for (const k of kits) momentsOf.set(k.id, await db.query("select id, start_s, end_s, lyric from kit_moments where kit_id=$1 order by sort, id", [k.id]));
  const rand = rng(7);
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];

  const fans: { id: number }[] = [];
  for (let i = 0; i < FANS.length; i++) {
    const [name, city] = FANS[i];
    const handle = name.toLowerCase().normalize("NFD").replace(/[^a-z]+/g, "_");
    const fan = await createFan(db, {
      phone: `+4070000${String(1000 + i)}`, name, city, age: 16 + ((i * 7) % 20), tiktokHandle: `@${handle}`, isSeed: true,
    });
    await joinArtist(db, fan.id, antonia.id);
    // a connected (mocked) TikTok account: Andrei's is the demo login's, the rest are the seed handles on their posts
    if (i < 24) await connectAccount(db, fan.id, "tiktok", i === 0 ? "andrei.popescu" : `seed${i}`);
    fans.push(fan);
  }

  // the paying members (the room): the only fans who can chat
  for (const i of [0, 1, 2, 3, 4, 5, 7, 8, 9, 12, 15]) await payTier(db, fans[i].id, antonia.id);

  // clips: fans 0-7 heavy batch, 8-15 middle, 16-23 light
  const batches: { fan: number; clip: number }[][] = [[], [], []];
  let urlN = 1;
  for (let i = 0; i < 24; i++) {
    const count = 1 + (i % 3);
    for (let c = 0; c < count; c++) {
      const kit = kits[(i + c) % kits.length];
      const ms = momentsOf.get(kit.id)!;
      const mo = ms[(i + c) % ms.length];
      const { code } = await issueCaptionCode(db, fans[i].id, kit.id);
      const clip = (await submitClip(db, {
        fanId: fans[i].id, kitId: kit.id, caption: pick(kit.caption_options), lyricLine: pick(kit.lyric_options),
        postUrl: `https://www.tiktok.com/@${i === 0 ? "andrei.popescu" : `seed${i}`}/video/${7300000000 + urlN++}`, disclosed: rand() > 0.2,
        code, startS: Number(mo.start_s), endS: Number(mo.end_s), momentId: mo.id, lyricsOn: kit.kind === "song",
        overlayText: mo.lyric,
      })) as { id: number };
      await approveClip(db, clip.id);
      batches[i < 8 ? 0 : i < 16 ? 1 : 2].push({ fan: i, clip: clip.id });
    }
  }
  const sizes = [400, 900, 2500, 6000, 12000, 31000, 75000, 140000, 380000];

  // batch 1: two readings each (growing), then fully released
  for (const b of batches[0]) {
    const s = pick(sizes.slice(3));
    await applyViewReading(db, b.clip, Math.floor(s / 3), "seed");
    await applyViewReading(db, b.clip, s, "seed");
  }
  await fastForward(db, 7);
  await fastForward(db, 28);
  // batch 2: first half released only
  for (const b of batches[1]) await applyViewReading(db, b.clip, pick(sizes), "seed");
  await fastForward(db, 7);
  // batch 3: everything still pending
  for (const b of batches[2]) await applyViewReading(db, b.clip, pick(sizes.slice(0, 6)), "seed");

  // these clips already have their views: the simulator treats them as finished and leaves the numbers alone
  await db.query("update clips set sim_days=30 where status='approved'");

  // tickets (stamps), party
  await claimTicket(db, fans[8].id, "BP26");
  await claimTicket(db, fans[9].id, "BP25");
  // fan 0 (the demo login) has a collection of three stamps
  for (const code of ["BP26", "GALAXIA26", "NIBIRU26"]) await claimTicket(db, fans[0].id, code);
  for (let i = 0; i < 4; i++) await joinParty(db, fans[i].id, antonia.id);

  // redemptions: a spread across the roster
  const rewards = await db.query<{ id: number; title: string }>("select id, title from rewards order by id");
  const idOf = (t: string) => rewards.find((r) => r.title === t)!.id;
  const wanted: [number, string][] = [
    // fan 0 is the demo login: it keeps 5,000 points to spend live
    [0, "Piesa nouă, cu 48 de ore înainte"], [1, "Poster semnat"], [1, "Piesa nouă, cu 48 de ore înainte"], [2, "Fotografie semnată"],
    [3, "Piesa nouă, cu 48 de ore înainte"], [10, "O lună în cameră"], [4, "Intrare înaintea publicului: București"],
    [5, "Credit în magazinul Global: 50 lei"], [6, "Bilet de o zi la Nibiru"], [6, "Credit în magazinul Global: 20 lei"],
    [7, "Loc la soundcheck: București"], [8, "Tricou doar pentru clipperi"], [9, "Bilet la concert: București"],
  ];
  for (const [i, title] of wanted) {
    try {
      await redeem(db, fans[i].id, idOf(title));
    } catch (e) {
      if (!(e instanceof AppError)) throw e; // not enough points / tier only: that is fine for the seed
    }
  }

  // chat (members only): fan messages and two artist posts, one tier-only
  const chat: [number, string][] = [
    [0, "Salut tuturor! Cine vine la Beach, Please?"], [1, "Am postat clipul cu refrenul din Levitate 🔥"],
    [3, "Piesa asta nu mai iese din cap"], [5, "Cine e la București pe 12?"], [2, "Podul e cel mai tare moment"],
    [8, "Mi-am luat biletul, abia aștept"], [9, "Sibiu, prezent!"], [12, "Cluj în casă 🔥"],
    [4, "Reluăm lansarea în seara asta?"], [7, "Brașov a ajuns la cameră"],
  ];
  for (const [i, body] of chat) await postFanMessage(db, fans[i].id, antonia.id, body);
  await postArtistMessage(db, antonia.id, "Levitate, acum pe toate platformele", false);
  await postArtistMessage(db, antonia.id, "Doar pentru membri: o secvență din videoclip, înaintea tuturor", true);
  await postArtistMessage(db, antonia.id, "Povestea refrenului din Levitate", true, { kind: "voice", durationS: 38 });
  // Real media: 24 s cut vertically from the GalaXia set (25:20–25:44), and the artist photo from the front page.
  await postArtistMessage(db, antonia.id, "De pe scena GalaXia, doar pentru voi", true, { kind: "video", durationS: 24, mediaUrl: "/material/room-galaxia-live.mp4" });
  await postArtistMessage(db, antonia.id, "Gata de lansare", false, { kind: "photo", mediaUrl: "/artists/antonia.jpg" });

  // live poll: the paying members vote, unevenly (5 / 3 / 2); fan 0, the demo login, has not voted yet
  const poll = (await createPoll(db, antonia.id, {
    question: "Ce piesă vrei la finalul următorului concert?",
    options: ["Levitate", "Jameia", "Iubirea mea e cu tupeu"],
    closesInHours: 48,
  })) as { id: number };
  const voters = [1, 2, 3, 4, 5, 7, 8, 9, 12, 15];
  const choices = [0, 0, 1, 0, 2, 0, 1, 0, 2, 1];
  for (let k = 0; k < voters.length; k++) await vote(db, fans[voters[k]].id, poll.id, choices[k]);

  // live Q&A: started 10 minutes ago, runs 2 hours; six questions, uneven upvotes, the top one answered
  const qa = (await startQa(db, antonia.id, "Q&A cu Antonia", 120, new Date(Date.now() - 10 * 60 * 1000))) as { id: number };
  const asks: [number, string, number][] = [
    [1, "Când anunți următoarele concerte?", 8],
    [2, "Cum alegi ce piesă deschide concertul?", 6],
    [3, "O să cânți Jameia la următorul concert?", 4],
    [4, "Ai un ritual înainte de a urca pe scenă?", 3],
    [5, "Cum a fost să lucrezi cu Gran Error?", 1],
    [7, "Mai vii la Nibiru vara viitoare?", 0],
  ];
  const qIds: number[] = [];
  for (const [i, body] of asks) qIds.push(((await askQuestion(db, fans[i].id, qa.id, body)) as { id: number }).id);
  const upvoters = [1, 2, 3, 4, 5, 7, 8, 9, 12, 15]; // not fan 0: the demo login still has upvotes to give
  for (let k = 0; k < asks.length; k++) {
    let given = 0;
    for (const u of upvoters) {
      if (given >= asks[k][2]) break;
      if (u === asks[k][0]) continue;
      await upvote(db, fans[u].id, qIds[k]);
      given++;
    }
  }
  await answerQuestion(db, qIds[0], "Datele apar întâi aici, în cameră. Membrii primesc codul de pre-sale.");

  // fans asked to be notified about the first two drops (alerts not sent yet)
  const drops = await db.query<{ id: number }>("select id from drops order by id");
  for (let i = 0; i < 12; i++) await notifyMe(db, fans[i].id, drops[0].id);
  for (let i = 4; i < 9; i++) await notifyMe(db, fans[i].id, drops[1].id);

  // everything the seed fans did is invented
  await db.query(
    "update points_records set mocked=true where fan_id in (select id from fans where is_seed)",
  );
}

/**
 * Core + demo fans in ONE transaction: on a remote database that is one connection for the whole seed instead
 * of a checkout and a BEGIN/COMMIT per step, and a failed seed leaves nothing behind. The functions the seed
 * calls open their own tx(); inside this one they simply reuse it.
 */
export async function seed(db: Db) {
  await db.tx(async (t) => {
    await seedCore(t);
    await seedDemo(t);
  });
}
