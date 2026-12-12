# Superurzi rebuild kit

What to bring into the 24 hours. The rehearsal app in `hackstage/rehearsal/` was built on 8 December 2026 from the three prompts below. Its code stays out of the contest: the organizers' rule is that code is written during the event, while plans and lists may be prepared. This file is the plan: the order, the prompts, the tables, the routes, the test and the seed content.

Each prompt below is the rehearsal prompt with the fixes from the rehearsal folded in, so the second build should need fewer corrections than the first.

## The order

| Step | What gets built | Depends on | Rehearsal run (one Sonnet agent) |
|---|---|---|---|
| 1 | Database, rules as data, the four points functions, routes, seed, the loop test | nothing | about 11 minutes, 23 tool calls |
| 2 | Staff screen and a bare fan test console | step 1 | about 4 minutes, 25 tool calls |
| 3 | The fan app, five tabs | step 1 (step 2 helps: it shows the response shapes) | two sittings, 112 tool calls: by far the biggest step |

Steps 2 and 3 can run at the same time on the day, by two people, once step 1's routes exist. They touch different files, apart from the shared stylesheet and the home page; give those two files to one of them.

After step 1, run the loop test before anyone builds a screen. After step 2, walk the loop by hand in two tabs (fan console and staff) before the fan app starts.

## Stack

- Next.js (App Router, TypeScript, Tailwind), one app holding the screens and the JSON routes.
- Postgres. All SQL is plain Postgres with no ORM: one schema file, one small wrapper with `query`, `one` and `tx`.
- The rehearsal ran Postgres in-process (PGlite) because the laptop had no database installed. **On the day use a hosted Postgres** (Neon or Supabase) so that several phones and several teammates hit one database and the app can be deployed. Only the wrapper file changes.
- Login is a stand-in: phone number plus a fixed code kept in the settings table. Real SMS needs a provider and an account; leave it out.
- Logic lives in `src/lib` as functions that take the database wrapper as their first argument, so the loop test calls them with no server running. Routes are thin.

## The scope, in one table

| Built for real | Faked behind a staff button | Left out, shown on a slide |
|---|---|---|
| Join, Pass, membership, level | View counts ("add views") | Staff access per company |
| Points ledger; every rate and price in a table | Day 7 and day 28 ("fast-forward") | Idle expiry and warnings |
| Clip: pasted link, approval queue, points | Tier payment (a mocked payment row) | Referrals, monthly caps |
| Banded view points, pending then confirmed | Ticket scan (demo codes) | Stock waves, pool weekly release |
| Redeem with limited stock, no overselling | Alerts (in-app only) | Meet and greets, signed-item month counts |
| Earned-tier check | Clips (placeholder video tiles) | Consent records, account deletion, admin log |
| Room chat, leaderboard, label numbers | Listening party (one stored start time) | Voice notes, mutes, Spotify |

## Rules that are data, with their starting values

| Table | Rows |
|---|---|
Changed on 2026-12-11 to the split model (see "Numbers and operations" below). Points come only from clips.

| Table | Rows |
|---|---|
| `earning_rules` | `clip_bonus` 300, paid once, when a clip first reaches `clip_min_views` |
| `view_bands` (points per 1,000 total views of one clip, counted from zero once the clip reaches `clip_min_views`) | 0 to 10,000 → 500 · 10,000 to 100,000 → 250 · 100,000 to 500,000 → 50 · nothing above |
| `settings` | `clip_min_views` 1000 · `tier_price_lei` 18 · `tier_paid_months` 1 · `max_clips_per_kit` 4 · `pool_close_pct` 80 · `view_release_stages` 7,28 · `login_code` 0000 · `party_window_min` 60 · `leaderboard_size` 20 · `dashboard_top_n` 10 · `messages_page_size` 50 |
| `rewards` (cost in points · stock, empty = unlimited · kind) | Intrare înaintea publicului 4,000 · 50 · item — Numele tău în generic 5,000 · 30 · item — Loc pe guest list 10,000 · 10 · item — Loc la soundcheck 12,000 · 8 · item — Obiect semnat în plus 12,000 · 50 · item — Upgrade la festival 15,000 · 5 · item — Tricou Antonia, ediție limitată 15,000 · 20 · item — O lună în cameră 1,800 · unlimited · room_month — Cod magazin: tricou 7,900 · unlimited · shop_code — Ultima brățară backstage 2,000 · 1 · item |
| `pools` | Lansare Levitate, 2,300,000 points, closes to new clips at 80% issued |

Worked numbers to check against (bonus + view points): 999 views = 0 · 1,000 = 800 · 12,000 = 5,800 · 100,000 = 27,800 · 500,000 and above = 47,800.

## Numbers and operations

Owned by the numbers chat. Decided by Tudor on 2026-12-11; where this section and the prompts below disagree, this section wins.

**The split model.** The room and Clip Studio no longer feed each other.

| | The room (fan club) | Clip Studio |
|---|---|---|
| Who | Follow free; members pay | Anyone who follows the artist |
| Free | The artist's public posts, drop dates | Everything |
| Paid, 18 lei a month | Chat, member-only posts, first to hear about drops and pre-sales ("Acces în avans"), giveaways | — |
| Points | None | The only source of points |

**Cut on 2026-12-11:** the earned tier and `checkTier` (with its 3,000 points, two-clip minimum and caps), the ×1.25 multiplier, levels, daily check-in, and points for joining, listening parties and ticket scans. In prompt 1, drop function 4 (`checkTier`), the multiplier in function 1 and the tier check after view payments; in prompt 3, drop the level, the tier progress lines and check-in from the Pass. The rows on the ticket, the earned tier's length, pending points toward the tier and level thresholds under "Decisions still open" no longer apply.

**Why each number is what it is**

| Number | Reason | Status |
|---|---|---|
| Peg 100 points = 1 leu of shelf value | Easy to read; points cannot be bought, sent or cashed out | Decision |
| 1,000-view threshold | Under it a clip is treated as a weak post. At 500 views the payout would be 550 points, 11 lei per 1,000 views, more than double the roughly $1 per 1,000 views that music clipping campaigns pay (research/10, thin source) | Decision; the threshold value is an assumption to test in a pilot, since how many views a typical fan clip gets is not sourced |
| Clip bonus 300 | Pays for the work of making the clip, once it has shown some reach | No derivation |
| View bands 500 / 250 / 50, nothing above 500,000 | The first band is about $1 per 1,000 views at shelf value; the steep fall stops one viral clip from emptying the pool (a clip earns at most 47,800 = 478 lei) | Partly derived |
| Halves at day 7 and day 28 | Time to catch bought views. A bot check before each half is the plan; it is not built | Reason stated |
| Membership 18 lei a month | Tudor's pick; Weverse memberships are $2 to 4 a month (research/06). About 14.9 lei after 21% VAT (VAT rate from memory, not checked) | Decision |
| Festival upgrade 15,000 | GA 5-day €214 → GA Plus €243 (research/03, snapshot 17 June 2026): €29, about 148 lei at about 5.1 lei per euro (rate from memory) | Derived |
| O lună în cameră 1,800 | 18 lei at the peg; the bridge from clipper to member | Derived |
| Cod magazin: tricou 7,900 | Shop price 79 lei (shop.globalrecords.com, seen 2026-12-11); unlimited stock, so the catalogue can always absorb the points issued | Derived |
| Limited tee 15,000 | 1.9 times the shop tee; only defensible as a limited-edition premium | Open |
| Early entry, credits, guest list, soundcheck, signed item | No shelf price exists; priced by scarcity | Assumption |
| Pool 2,300,000 | The team docs (economy of 3 December): 8,000 lei of cash funds about 2.3M points, which assumes a point costs Global 35% of its shelf value (23,000 lei × 35% ≈ 8,000 lei). The 35% has never been measured against real merch and ticket costs. At 12,000 views a clip the pool pays for about 396 clips, 4.8M views | Assumption (the 35%) |
| Close at 80% | Leaves 20% for views still arriving on clips already approved | No derivation |

**What membership gives, built on 2026-12-11** (Tudor's pick, so the paid room is worth 18 lei). Everything below is members-only; a follower sees it locked with "Devino membru".
- **Member card on the Pass:** "Membru #N" (order of the fan's first membership with the artist), "din <lună an>", months held. Concert collection: ticket stamps as a grid with event and date (`tickets.event_date`).
- **Artist posts beyond text:** voice notes, studio videos, photos (`messages.kind`, `media_url`, `duration_s`); playback is simulated when there is no file.
- **Pre-sale code in Drops:** a drop with `presale_at` gives each member their own code once the pre-sale opens, the same code every time (`presale_codes`).
- **Live poll** pinned on top of the room's posts, one vote per member, results visible to members (`polls`, `poll_votes`).
- **Q&A:** a live session with a banner; members ask (200 characters max), upvote once (not their own) and read the artist's answers (`qa_sessions`, `qa_questions`, `qa_votes`).
- The room is split into Postări · Q&A · Chat. The staff page posts voice/video/photo as the artist, creates and closes polls, starts and ends a Q&A and answers questions.
- Seed: four event codes (BP25, BP26, GALAXIA26, NIBIRU26; the demo login has not used BP25, so it can be typed on stage), a voice note, a video, a photo, the closing-song poll, a live "Q&A cu Antonia" with six questions, the Bucharest tour date's pre-sale open.

**Clip Studio as a cutter, built on 2026-12-11** (Tudor's flow; it also answers the Jackpot, "UGC-style videos made automatically"). The fan adds the person (their caption, text, their account's audience); the app does the edit. Kits are no longer finished hook clips.
1. **The artist uploads material**: concert, studio session, backstage, the song with a lyric visual (`kits.kind`, `duration_s`, `orientation`, `sound_url`, `hashtag`, `poster_url`). The team marks strong moments (`kit_moments`: start, end, label, optional lyric).
2. **The fan cuts**: picks a moment chip or drags start/end handles on the timeline (7–60 s, settings `clip_min_s`/`clip_max_s`).
3. **Makes it theirs**: 9:16 frame with an "Încadrare" slider for landscape material, a top text (suggestions or their own), lyrics on/off.
4. **Downloads**: a real export in the browser (canvas + MediaRecorder, 720×1280, MP4 where supported, else WebM, recorded in real time). Same step issues a personal code (`caption_codes`, e.g. `SUDF6N`) and shows the caption with code + `#AntoniaLevitate`, a copy button and a "Sunetul oficial" link.
5. **Pastes the link**: platform comes from the URL (TikTok, Instagram, YouTube Shorts). The fan must have that platform connected (`fan_accounts`, mocked connect, no OAuth); a tiktok.com/@handle link must match the handle; the code must be theirs, for that kit, unused.
6. **Code check**: setting `caption_check` = `demo` (marks it found) or `oembed` (reads the public TikTok/YouTube oEmbed title; Instagram stays pending for staff). Staff can mark found/missing; approval needs found.
7. **Views**: in production, read from the connected account (TikTok and Instagram need the fan's login and platform approval; YouTube public counts need only a key; from memory, unverified). For the demo, staff press "+1 zi / +7 zile / +28 zile": every approved clip grows on a curve (jump in the first days, then flat), payouts fire as thresholds are crossed and release stages confirm at day 7 and 28. Each clip's outcome can be set on the staff page (`clips.sim_potential`: flop 600 / normal 15k / viral 150k); leave it on auto and ~10% of clips flop. **Before demoing, set the presenter's clip to viral.**
- Placeholder material in `public/material/` (moving gradients + a synthesized beat, no real footage) is made by `scripts/make-material.sh`. **Swap in real footage before the demo**; moments must be re-marked to match.
- Error codes the screens map: BAD_URL, CODE_INVALID, ACCOUNT_NOT_CONNECTED, ACCOUNT_MISMATCH, BAD_RANGE, BAD_HANDLE, CODE_NOT_FOUND (staff).

**Loop test:** now 27 steps in `scripts/loop-steps.ts`: the 14 below, plus member card, ticket collection, voice note lock, pre-sale, poll and Q&A (15–20), plus the cutter flow (21–27: issue code; wrong code, not connected, handle mismatch, bad URL; bad range; valid submit, approval blocked until the code is found; simulate +1, +7, +28 days). The first 14 are (follow, ticket stamp, approval pays nothing, the 1,000-view threshold and bonus, membership without multiplier, chat for members only, one-fan fast-forward, redeem, a month in the room, unlimited shop code, the last-item race, pool cap, party joins, notify). The ten-step list under "The loop test" above describes the old model.

**Still open:** what a ticket scan gives (for now a stamp on the Pass, no points); where the pool size comes from; the limited tee's price; giveaway wording (a free way to enter keeps it from being a paid draw); who approves clips and how many a day; how views are read without staff typing them; the bot check; how rewards are delivered (one-use Shopify codes for goods, a door list for access); what one launch costs Global in cash; the pilot.

## Tables (23)

`artists`, `songs`, `fans`, `memberships`, `earning_rules`, `view_bands`, `settings`, `levels`, `pools`, `kits`, `clips`, `points_records`, `view_readings`, `rewards`, `redemptions`, `tiers_held`, `payments`, `messages`, `listening_parties`, `drops`, `notify_requests`, `alerts`, `tickets`.

The one that matters is `points_records`: fan, artist, signed `delta`, `base_points` (before the tier multiplier), `multiplier`, reason, what it refers to, clip, pool, status (`pending`, `confirmed`, `reversed`), `release_stage` (7 or 28 for view points), a unique `idem_key`, a `mocked` flag and the time. The balance is the sum of confirmed deltas. Nothing changes a balance without a row, and a mistake is reversed, not deleted.

Columns for the rest are listed in prompt 1.

## Routes (38 handlers)

**Fan:** `POST auth/login` · `POST auth/logout` · `POST auth/phone-check` · `GET me` · `GET artists/[slug]` · `GET artists/[slug]/me` · `GET artists/[slug]/room` · `POST artists/[slug]/join` · `POST artists/[slug]/checkin` · `GET, POST artists/[slug]/messages` · `POST artists/[slug]/party/join` · `GET artists/[slug]/kits` · `GET artists/[slug]/rewards` · `GET artists/[slug]/tier` · `POST artists/[slug]/tier/pay` · `GET artists/[slug]/leaderboard` · `POST clips` · `GET clips/mine` · `POST rewards/[id]/redeem` · `GET redemptions/mine` · `POST drops/[id]/notify` · `POST tickets/claim` · `GET points/mine` · `POST alerts/read`

**Staff:** `GET staff/queue` · `GET staff/clips` · `POST staff/clips/[id]/approve` · `POST staff/clips/[id]/reject` · `POST staff/clips/[id]/views` · `POST staff/kits/[id]/approve` · `POST staff/fast-forward` · `GET staff/drops` · `POST staff/drops/[id]/send-alerts` · `POST staff/messages` · `GET staff/dashboard`

**Lobby:** `GET artists` (every artist with fan count, whether the room is open, and whether the logged-in fan is a member)

**Dev:** `POST dev/reset`

Errors are `{error: {code, message}}` with a fitting status. An action sent twice (join, check-in, party join, your own ticket) returns 200 with `awarded: false`, not an error.

## The loop test (the acceptance test for step 1)

Ten steps against an empty database that has only the rules. Every number below came out of the rehearsal run.

1. A new fan logs in and joins: balance 100.
2. Claims an event code (`bp-26`): a stamp, no points. The same code again adds nothing; another fan claims the same code too; an unknown code gives `TICKET_NOT_FOUND`.
3. Submits two clips on two kits, staff approve both: 1,700.
4. A reading of 12,000 views on clip A: 5,500 pending, as 2,750 at stage 7 and 2,750 at stage 28. The same reading again adds nothing. 4,000 views on clip B: 2,000 more pending. A lower reading adds nothing.
5. The tier check reports met: clip A capped at 2,000, clip B capped at 2,000, small actions capped at 600, total 4,600 of 3,000 with 2 clips. An earned tier exists and ends at the start of the month after next.
6. A reading of 20,000 on clip A adds 2,000 base points, paid as 2,500 with the 1.25 multiplier.
7. Fast-forward stage 7, then stage 28: pending is 0 and the balance is 11,700.
8. Redeeming Early entry (4,000) returns a code and leaves 7,700. Redeeming something unaffordable returns `NOT_ENOUGH_POINTS` and changes nothing.
9. Two fans redeem a one-item reward at the same moment: one wins, the other gets `OUT_OF_STOCK` and keeps their points.
10. A tiny pool closes once 80% is issued; a new clip gets `POOL_CLOSED`; views on a clip approved earlier are still paid until the budget is used up.

## Seed content

- **Artist and song:** Antonia (Global Records), "Levitate" (with Gran Error), page `/antonia`, hashtag `#AntoniaLevitate`, pre-sale codes `ANTONIA-XXXX`. Swapped in on 2026-12-11 for the invented NOVA / "Miez de Noapte". Room posts, poll and Q&A are written as neutral titles, with no quotes put in her mouth. Song length 134 s and hook start 0:47, both from the official music video.
- **Lobby:** eight more artists whose rooms are not open, each with a genre line: INNA, Carla's Dreams, The Motans, Irina Rimes, Minelli, Alina Eremia, Gran Error, SICKOTOY (the names Global Records lists first on its own artists page). Their photos and Antonia's are the tile photos from globalrecords.com/our-artists, downloaded on 2026-12-11 and resized to 1,200 px. Photos go in `public/artists/<slug>.jpg`; without a file the tile shows its placeholder. Keep the number of closed rooms even, so the two-column grid has no gap.
- **Pool:** "Lansare Levitate", 2,300,000 points, funded by the label.
- **Material** (all approved, each with three captions and its marked moments): "Concert la GalaXia" (38:44, 5 moments), "Din studio: Levitate" (1:00, 3), "Backstage la GalaXia" (0:45, portrait, 2), "Levitate, videoclipul oficial" (2:14, 4 moments).
  - **The music video is real footage** (`public/material/levitate-videoclip.mp4`, 960×720, 25 MB, converted from the 1440×1080 original; poster = the frame at 0:30). Its moments sit on the loudest stretches, found by measuring loudness per second, not by listening: Începutul 0:02–0:16, Refrenul 0:47–1:02, Refrenul, a doua oară 1:33–1:48, Finalul 1:56–2:11. Correct the labels if the chorus sits elsewhere. `scripts/make-material.sh` no longer renders this file.
  - **The GalaXia concert is real footage too** (`public/material/concert-galaxia.mp4`, the full 38:44 set, 1280×720 at 30 fps, 689 MB, converted from the 1.6 GB 1080p60 original; the sound ends at 35:27; poster = the frame at 8:23). The server sends it in parts (range requests), so the cutter loads only the stretch being watched. Five moments on the loudest 20-second stretches, by measured loudness: Începutul 1:30, Prima parte 8:22, Mijlocul serii 12:13, Vârful serii 23:23 (loudest), Ultima parte 27:43. `scripts/make-material.sh` no longer renders this file.
  - Studio and backstage are still generated placeholders (`studio-levitate`, `backstage`).
  - The lyric line on every moment is a song tag ("♪ Levitate · Gran Error x Antonia"), not the song's words; the team types real lines when it re-marks moments.
- **Rewards:** Early entry 4,000 (50 in stock) · Name in a video's credits 5,000 (30) · Guest list place 10,000 (10) · Soundcheck place 12,000 (8, tier only) · Extra signed item 12,000 (50) · Festival upgrade 15,000 (5) · Limited merch tee 15,000 (20) · Last backstage wristband 2,000 (1, for the "last place" moment).
- **Tickets:** one short code per event, shared by everyone who was there; each fan claims it once (table `ticket_claims`), and case, spaces and dashes are ignored, so `bp-26` works. `BP25` "Beach, Please! 2025" (9 Jul 2025, from memory), `BP26` "Beach, Please! 2026" (8 Jul), `GALAXIA26` "Antonia · GalaXia" (18 Jul 2026, a date assumed inside the festival, not confirmed), `NIBIRU26` "Antonia · Nibiru Center Stage" (23 Aug 2026, from a listing). Mock only: a real ticket would carry its own scannable code.
- **Drops:** one release, one tour date, one merch drop, all in the future. One listening party a couple of minutes after seeding.
- **Fans:** about 30 seeded fans across București, Cluj-Napoca, Iași, Timișoara, Constanța, Brașov, Craiova, Sibiu and Oradea, with their history made by calling the real functions, so the leaderboard, the pool and the label's numbers agree with the rules. Seeded and mocked data carries a flag.

## Prompt 1: the backend

> Build the backend of "Superurzi", a superfan app: fans join an artist's room, earn points mostly by posting clips, and spend points on rewards. No screens in this task: the database, the logic, JSON routes and a test script. Keep the routes tidy; screens are built on them next.
>
> **Setup.** Next.js with TypeScript, App Router, Tailwind, `src/` directory. Postgres with plain SQL and no ORM: `src/db/schema.sql` holds every table; `src/db/index.ts` exposes `query`, `one` and `tx` (a transaction) and a way to open an empty database for the test. All business logic is in `src/lib/*.ts` as functions taking the database wrapper first. Route handlers are thin and run on the Node runtime.
>
> **No number in code.** Every rate, price, cap and threshold is a row in `earning_rules`, `view_bands`, `settings`, `levels` or `rewards`, read at run time. [Paste the "Rules that are data" table.]
>
> **Tables.** `artists(id, slug, name, tagline, image_url, room_open)` · `songs(id, artist_id, title, hook_start_s)` · `fans(id, phone unique, name, city, age, tiktok_handle, is_seed, created_at, last_activity_at)` · `memberships(fan_id, artist_id, joined_at)` unique per pair · `earning_rules(action pk, points, note)` · `view_bands(from_views, to_views, points_per_1000)` · `settings(key pk, value)` · `levels(name, min_points)` · `points_records(id, fan_id, artist_id, delta, base_points, multiplier, reason, ref_type, ref_id, clip_id, pool_id, status, release_stage, idem_key unique, mocked, created_at)` · `pools(id, artist_id, name, sponsor_name, budget_points, issued_points, status)` · `kits(id, artist_id, song_id, title, hook_label, video_url, caption_options, lyric_options, status)` · `clips(id, kit_id, fan_id, artist_id, pool_id, caption, lyric_line, platform, post_url unique, disclosed, status, submitted_at, reviewed_at)` · `view_readings(id, clip_id, total_views, source, mocked, read_at)` · `rewards(id, artist_id, title, description, cost_points, stock_total, stock_left, tier_only, sponsor_name)` · `redemptions(id, fan_id, reward_id, points_spent, code, status, created_at)` · `tiers_held(id, fan_id, artist_id, route paid|earned, starts_at, ends_at)` · `payments(id, fan_id, artist_id, amount_lei, provider_ref, status, mocked, created_at)` · `messages(id, artist_id, fan_id, author_type fan|artist, body, tier_only, created_at)` · `listening_parties(id, artist_id, song_id, starts_at)` · `drops(id, artist_id, type, title, goes_live_at)` · `notify_requests(drop_id, fan_id)` unique · `alerts(id, fan_id, drop_id, body, read, created_at)` · `tickets(code pk, event_name, artist_id, event_date)` · `ticket_claims(code, fan_id, claimed_at)` unique per pair.
>
> **Balance.** The sum of `delta` over confirmed records, across the whole app, not per artist. Pending is the sum over pending records. Records are reversed by status, never deleted.
>
> **Four functions that need care.**
> 1. `awardPoints`: reads the rule unless base points are passed in. If the `idemKey` exists, it returns the existing record and awards nothing. It applies the tier multiplier only to `clip_approved` and `views`, only if the fan holds an active tier for that artist at that moment, and stores base and multiplier separately. With a pool, it adds to `issued_points` and closes the pool once issued reaches `pool_close_pct` of the budget. It returns `{record, created}`, then runs the tier check (with an option to defer it).
> 2. `applyViewReading(clipId, totalViews)`: always stores the reading. It works out the banded total, subtracts the base points already recorded for that clip's views, and writes a positive difference as two pending records: half at release stage 7, the rest at stage 28. Both halves are written at the same tier state, and the tier check runs once afterwards. A lower reading awards nothing. Only approved clips earn. After the pool closes, views are still paid until the budget is used up; cap the payment, multiplier included, at what the pool has left. `fastForward(stage)` confirms every pending record of that stage.
> 3. `redeem(fanId, rewardId)`: one transaction that locks the fan row and the reward row, checks tier-only, stock and balance, lowers the stock, writes the negative record and creates the redemption with a short code. Typed errors: `OUT_OF_STOCK`, `NOT_ENOUGH_POINTS`, `TIER_ONLY`.
> 4. `checkTier(fanId, artistId)`: for the current calendar month, sums base points with that artist that are not reversed (pending counts), each clip counting for at most `tier_clip_cap` and all non-clip actions together for at most `tier_small_cap`, with at least `tier_min_clips` approved clips. If the total reaches `tier_points_needed` and there is no active tier, it inserts an earned tier from now to the end of the next calendar month. It returns `{points, needed, clips, clipsNeeded, met}`.
>
> **Simple logic.** Submit a clip (kit approved, pool open, link unique, fan is a member); approve it (at most `max_clips_per_kit` approved per fan per kit; awards `clip_approved` from the pool, confirmed at once); reject it; join the artist; claim a ticket once; check in once a day; join a party once; pay for the tier (a mocked payment row and a paid tier; a payment never becomes points); level from total points earned with the artist; leaderboard by confirmed points earned, so spending does not lower rank; send drop alerts as in-app rows, tier holders first; tier-only messages come back as `body: null, locked: true` to fans without a tier.
>
> **Routes.** [Paste the "Routes" list.] The screens need these read routes, which the first rehearsal missed: approved clips with latest views and points for staff; drops with their notify counts for staff; the tier's price and thresholds; one call that returns everything about the fan with this artist (membership, level, tier, tier progress, rank, which drops they asked about); marking alerts read; how many fans joined the listening party.
>
> **Seed.** [Paste "Seed content".] Give the seeded fans their history by calling the real functions.
>
> **Test.** `npm run loop` runs the ten steps against an empty database with `node:assert` and prints each one. [Paste "The loop test".] Also start the server once, reset, log in with curl and a cookie jar, and call four routes to prove the database works inside the server.
>
> **Report.** Whether the test passes, with its output; the curl results; the files created; anything changed from this prompt and why. Do not claim something works unless you ran it.

## Prompt 2: the staff screen and the test console

> Add two screens on the finished backend. Read the route handlers first and use the real response shapes. Do not change existing behaviour; add a read route only where a screen needs data no route returns. The loop test must still pass. No number hard-coded that the API gives. Client components with `fetch` and a poll of about 3 seconds; no realtime library.
>
> **`/staff`**, desktop width, dark, dense and plain; mocked data carries a small "mocked" tag. Sections: (1) approval queue: submitted clips with fan, city, kit, caption, lyric line, platform, link and time, with Approve and Reject; pending kits with Approve. (2) Clips and views: every approved clip with latest views and points pending and confirmed; a field to set the new total and quick buttons for +1,000, +10,000 and +100,000; the result of the last action. (3) Time: "Fast-forward to day 7" and "Fast-forward to day 28", each showing how many records it confirmed. (4) Post as the artist, with a "tier holders only" box. (5) Drops with their notify counts and "Send alerts". (6) Numbers: the pool as a bar; points confirmed against pending; tiers paid against earned and the mocked tier money; fans by city; top fans; rewards with stock left; clips and views per kit and per caption. (7) Reset demo, with a confirm step.
>
> **`/try`**, phone width, deliberately bare: log in; balance and pending, level, tier status and progress, a mocked "Pay for the tier" button; join, check in, claim a ticket, join the party; submit a clip and see "My clips"; the rewards with Redeem; drops with "Notify me"; the room's messages and a field to write; the points records; log out.
>
> **Check.** Lint, type check, build, loop test. Then walk the loop with curl the way the screens do: new fan, join, clip, approve, views, both fast-forwards, redeem.

## Prompt 3: the fan app

> Build the fan's screens at `/[artist slug]`, phone-first at 390 px, in Romanian with diacritics, informal "tu". Read the test console first: it already calls every fan route. Reuse its fetch and polling helpers. Do not touch the staff screen or the test console.
>
> **Lobby, at the front door (`/`):** every artist of the label as a picture tile, two per row, the first open room as a full-width featured tile. A tile shows the artist's photo with the name large over it and a short genre line; with no photo it shows a designed placeholder with the name or initials, each one slightly different. An open room shows how many fans are in and goes into that room; if the logged-in fan is a member it says so. A room that is not open is dimmed, tagged "În curând" and is not a link. Logged in, the top shows the fan's name and balance. The artist mark at the top of a room links back to the lobby. A closed artist's address shows a short "se deschide în curând" page.
>
> **Text on screen, the rule for every tab.** A screen shows names, numbers, states, labels on controls, and error and status messages. It does not show sentences that explain a rule, sentences that repeat the label or button beside them, hints beside section titles, or empty-state paragraphs (an empty list shows nothing; the button that fills it stays). Every explanation of how points, clips, tiers and tickets work goes in one "Cum funcționează" sheet, opened from an info button in the room's header and from small links where a rule matters, with all its numbers read from the API. Each tab has a page heading for screen readers only; the tab bar is the visible title. No "demo" badges, except one line under the tier's pay button saying nothing is charged.
>
> **Entry:** the artist's landing (name, song, one line on what you get, how many fans are in, one button), then phone and code, then name, city and age for a new fan. The fan joins and lands on the Pass with the first points arriving.
>
> **Five tabs.**
> 1. **Pass:** name, city, level with progress to the next; the confirmed balance as the biggest thing on the screen; pending points apart, shown only when there are some; the tier for this artist with both routes (two short progress lines toward earning it, and a button with the price), a "Ce primești" link to the sheet, and the demo-payment line; ticket stamps and a button for a code; daily check-in; the last three points records, with a mark only on pending ones; alerts behind a bell with a count.
> 2. **Cameră:** the artist's posts, distinct from fan chat; tier-only posts locked with a "Deblochează" button; chat with a field; a listening-party banner with a countdown, and a party view where a clock derived from the start time drives a progress bar, so every phone shows the same second; the top five fans plus the fan's own rank, with "Vezi tot" for the rest.
> 3. **Clip Studio:** the pool as a bar; approved kits as 9:16 cards with a designed placeholder when there is no video; a short flow: caption and lyric line, "partea ta" (a selector only), post it from your phone, paste the link, platform, disclosure, submit; what a clip earns as one line from the API's numbers ("+300 la aprobare · până la 500 la 1.000 de vizualizări") with a link to the sheet; "Clipurile mele" as a small timeline: trimis, aprobat, vizualizări, confirmat.
> 4. **Recompense:** compact cards: title, cost, a thin bar, then one line with the stock left and either the points missing or the redeem button; a tier-only mark with a "Deblochează" button; the description only in the confirm sheet; then the code, large; "Recompensele mele".
> 5. **Drops:** countdowns, an "Anunță-mă" switch that reflects the saved state; the fan's alerts. No intro paragraph; that tier holders hear first is said in the sheet.
>
> **The moment that matters.** Everything polls every 3 seconds. When the balance or the pending amount changes, the number counts to its new value and a toast names what happened ("+300 puncte · clip aprobat"). This is what the audience watches while staff press buttons on the other screen.
>
> **Look.** Near-black, off-white text, one loud accent (lime in the rehearsal), a second colour only for tier and locked things (pink). Flat surfaces, hairline borders. A bold display face for the big numbers (Unbounded), system sans elsewhere. Tap targets of 44 px, no text under 12 px, a label on every icon button and input, a visible focus ring, safe-area padding under the tab bar, small quick motion that respects reduced-motion. Hide the framework's dev badge.
>
> **Check.** Lint, type check, loop test. Open it at 390×844, log in as a new fan, visit all five tabs and look at each: overflow, cut-off text, contrast, the tab bar covering content.

## What went wrong in the rehearsal

**Step 1**
- The tier started between the two halves of one view payment, so the second half was paid at 1.25. Fix: write both halves first, then check the tier once. It is in prompt 1.
- Redeem checked the balance with one artist only. Fix: whole-app balance. It is in prompt 1.
- The last view payment from a nearly empty pool could exceed the budget by up to 25% for a tier holder, because the cap was applied before the multiplier. Prompt 1 now says to cap the multiplied amount. Fixed in the rehearsal on 2026-12-11 (the pool row is locked and the multiplied amount is cut to what is left).
- A seeded fan had claimed `BP-DEMO-001`, the code hinted on the screen.

**Step 2**
- Three read routes were missing and had to be added while building the screens (approved clips for staff, drops with counts, the tier's price). They are in prompt 1 now.
- "Submit clip" stayed disabled until the disclosure box was ticked, with nothing saying why. Fixed: the button stays enabled and a tap shows what is missing under the link field or the checkbox.
- Fast-forward confirmed every fan's pending points. Fixed: it takes an optional fan, and the staff page lists the fans who have pending points.

**Step 3**
- Four more routes were needed: the room's public numbers with the server's time, the fan's own rank and notify state, marking alerts read, and a phone check so a returning fan skips the name step. All four are in prompt 1 now.
- The welcome moment never closed, because its timer restarted on every 3-second poll. Anything timed must not depend on polled data.
- Next.js puts a round dev badge in the bottom-left corner, on top of the first tab. Set `devIndicators: false` in the Next config before showing it on a phone.
- The song's length was a constant in the party screen. Fixed: `songs.length_s`, served with the party.
- Reward titles were seeded in English under a Romanian screen. Write all seed text in the language of the screens.
- The first build was heavy with text: a sentence of explanation under most numbers, a "DEMO" badge on every faked part, a page title repeating the tab bar, an empty-state paragraph in every empty list, twenty leaderboard rows. It was cut in a second pass; the rule is now in prompt 3 ("Text on screen").
- "Anunță-mă" could not be switched off. Fixed: `DELETE drops/[id]/notify`, and the switch works both ways.
- The party screen first opened only after the join call and a full reload had finished. Open it at once and let the join finish behind it.
- A two-line heading in capitals set too tight made the breve of "Ă" touch the "O" above it, which read as a "Q". Give capital headings with diacritics a line height of at least 1.15.
- The listening party starts two minutes after seeding and lasts one song. To show it on stage, reseed just before, or add a staff button that starts a party.

**What was checked by hand at phone size (375 px), after a reseed**
- The lobby, logged out and logged in (name, balance, "Ești înăuntru", fan count going from 30 to 31), the closed tiles, entering Antonia's room and the link back.
- The landing, the phone and code step, the new-fan step, and the Pass with the first 100 points.
- All five tabs, the party countdown and the live party clock (0:10 of 3:15, five fans).
- With the fan app open, staff approved a clip and added 12,000 views: the balance went from 200 to 500, and a toast read "+5.500 puncte în așteptare · vizualizări" while pending counted up, with no reload.
- Not checked by hand: the clip flow's steps, the redeem sheet and code screen, the alerts sheet. The agent that built them looked at each in its own browser.

## Fix pass, 2026-12-11 (fold these into prompts 1 to 3 on the day)

**Rules**
- A level comes from confirmed points only. Tier progress still counts pending points.
- Paying for the tier twice writes one payment: lock the fan row, and if a paid tier is active return it with `already: true`. The pay button is dead while a request is in flight.
- A ticket scan counts in full toward the earned tier, outside the 600-point cap on small actions. This is an assumption, not a decision from the team. It makes the tier reachable sooner: join 100 + ticket 1,000 + one clip capped at 2,000 already gives 3,000 (the two-clip minimum still applies).
- The amount charged to a pool is capped after the multiplier, with the pool row locked, for clip approvals as well as views. The two view halves are computed from what was actually granted.

**Staff controls for the demo**
- "Start listening party in 30 s": `POST staff/party/start` inserts a new party row each time (the join bonus is keyed by party, so each one pays once); the newest party is the one served. `GET staff/party` shows its state.
- Fast-forward for one fan or all: optional `fanId` on `POST staff/fast-forward`; `GET staff/pending` lists fans with pending points.
- Two resets: "keep fans" re-inserts every non-seed fan with the same id (the login cookie is the fan id) and re-joins them, so phones in the room stay logged in with only their joining points; "everything" wipes all.

**Schema changes on a database that already has data**
- `create table if not exists` does not add a column to an existing table. Start-up now also runs idempotent `alter table ... add column if not exists` steps plus a backfill, under the bootstrap lock when hosted. Plan this from the first deploy, or every schema change means a reset in front of testers.

**Loop test:** now 16 steps (levels and one-fan fast-forward, double pay, notify on and off, ticket toward the tier, tier holder against a nearly empty pool, starting a party).

## Putting it online

The rehearsal was deployed on 8 December 2026 so friends could try it. What it took, in order:

1. **A hosted Postgres.** The database wrapper picks its driver at start: the `pg` package when `DATABASE_URL` is set, the in-process database otherwise. Build it this way from the first hour on the day; adding it afterwards was a whole extra step.
2. **A real pool means real races.** The in-process database ran one statement at a time. On a pool, a double tap could produce a 500 or a second record. The fixes: `on conflict do nothing` then re-read for points, logins and clip links; a row lock on the clip and on the pool while a view reading is applied; a row lock on the fan before an earned tier is inserted. A script with eight race checks passed against the hosted database.
3. **Vercel project and database.** `vercel project add`, `vercel link`, then `vercel integration add neon` with the free plan and a region. Put the functions in the same region as the database (`regions` in `vercel.json`).
4. **Set the framework.** A project made from the command line has no framework preset, and the first deploy answered "not found" on every page. `"framework": "nextjs"` in `vercel.json` fixed it.
5. **Keep local and live apart.** The integration writes the credentials to `.env.local`, which the local dev server loads by itself. Rename the file, or local testing changes the live data.
6. **The schema file has to ship.** It is read from disk at run time, so it must be named in the Next config's file-tracing includes.
7. **Seed from the server, not the laptop.** A full reseed took 88 seconds from a laptop and under 4 seconds from the deployed app, which sits next to the database.

The staff page, the test console and the reset button have no login in the rehearsal.

## Decisions still open

| Decision | What the rehearsal does |
|---|---|
| Does a ticket scan count under the 600-point small-action cap toward the tier? | Yes. The economy lists only joining, listening and check-ins under that cap, so a scan arguably counts in full. |
| How long an earned tier lasts | From the day the rule is met to the end of the next calendar month. |
| Do pending view points count toward earning the tier? | Yes. Otherwise a clipper waits up to 28 days for a tier they have earned. |
| Level thresholds | 0, 1,000, 5,000, 20,000: placeholders. |
| Clip rendering | Placeholder tiles. A mock video is planned separately. |
