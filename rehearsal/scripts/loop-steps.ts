/* The fan-loop steps (points model v2), on any Db that holds the schema and seedCore (no demo fans). Used by loop.ts and pg-check.ts. */
import assert from "node:assert/strict";
import type { Db } from "../src/db";
import { AppError } from "../src/lib/errors";
import { approveClip, submitClip } from "../src/lib/clips";
import {
  connectAccount, disconnectAccount, issueCaptionCode, listAccounts, potentialViews, setCodeStatus, simulateViews, viewsAt,
} from "../src/lib/material";
import { roomInfo, fanExtras, phoneCheck } from "../src/lib/fan-extras";
import { revealPresale } from "../src/lib/presale";
import { closePoll, createPoll, roomPoll, staffPolls, vote } from "../src/lib/polls";
import { answerQuestion, askQuestion, endQa, roomQa, staffQa, startQa, upvote } from "../src/lib/qa";
import {
  claimTicket, joinArtist, joinParty, listMessages, loginFan, nextParty, notifyMe, postArtistMessage, postFanMessage,
  startParty, unnotifyMe,
} from "../src/lib/fans";
import { buildMe } from "../src/lib/me";
import { balance, fastForward, pendingPoints } from "../src/lib/points";
import { addConcertTickets, redeem, updateRewardStaff } from "../src/lib/rewards";
import { buildDashboard, rewardEconomy } from "../src/lib/dashboard";
import { createDb } from "../src/db";
import { materialOnThisMachine, seedCore } from "../src/db/seed";
import { hasActiveTier, payTier } from "../src/lib/tiers";
import { applyViewReading } from "../src/lib/views";
import { activeMultiplier, listBoosts, setBoost } from "../src/lib/boosts";

let n = 0;
const step = (msg: string) => console.log(`\n[${++n}] ${msg}`);
const say = (msg: string) => console.log(`    ${msg}`);

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "NO_ERROR";
  } catch (e) {
    if (e instanceof AppError) return e.code;
    throw e;
  }
}

const q = async <T>(db: Db, sql: string, p: unknown[] = []) => (await db.one<T>(sql, p))!;

async function newFan(db: Db, phone: string, name: string) {
  const { fan } = await loginFan(db, { phone, code: "0000", name, city: "București" });
  return fan;
}

/** Test kits: copies of the first kit, title starting with this. Only the test database gets them, never the app. */
const TEST_KIT = "Test kit ";

/**
 * The steps need three kits. The app seeds only the material whose video is on this machine (one to three kits),
 * so the test tops up with copies of the first kit, moments included.
 */
async function topUpKits(db: Db, need = 3) {
  const have = await db.query<{ id: number }>("select id from kits where status='approved' order by id");
  for (let i = have.length; i < need; i++) {
    const k = await q<{ id: number }>(db,
      `insert into kits (artist_id,song_id,title,hook_label,video_url,caption_options,lyric_options,status,
                         kind,duration_s,orientation,sound_url,hashtag,poster_url,assets)
       select artist_id,song_id,$2,$2,video_url,caption_options,lyric_options,status,
              kind,duration_s,orientation,sound_url,hashtag,poster_url,assets from kits where id=$1 returning id`,
      [have[0].id, `${TEST_KIT}${i + 1}`]);
    await db.query(
      `insert into kit_moments (kit_id,start_s,end_s,label,lyric,sort,kind,why,score,layout)
       select $2,start_s,end_s,label,lyric,sort,kind,why,score,layout from kit_moments where kit_id=$1`,
      [have[0].id, k.id]);
  }
}

export async function runLoop(db: Db) {
  const antonia = await q<{ id: number }>(db, "select id from artists where slug='antonia'");
  await topUpKits(db);
  const kits = await db.query<{ id: number }>("select id from kits where status='approved' order by id");
  /** Submits through the real flow: connected TikTok account, a freshly issued caption code, a valid 10 s range. */
  const submit = async (fanId: number, kitId: number, url: string, poolId?: number) => {
    if (!(await listAccounts(db, fanId)).some((a) => a.platform === "tiktok")) await connectAccount(db, fanId, "tiktok", `fan.${fanId}`);
    const { code } = await issueCaptionCode(db, fanId, kitId);
    return (await submitClip(db, {
      fanId, kitId, postUrl: url, caption: "test", lyricLine: "test", disclosed: true, poolId, code, startS: 10, endS: 20,
    })) as { id: number };
  };
  const recCount = async (fanId: number) => (await q<{ n: number }>(db, "select count(*)::int n from points_records where fan_id=$1", [fanId])).n;
  /** A new follower with one approved clip. */
  const clipFan = async (phone: string, name: string, kitIdx = 0, poolId?: number) => {
    const f = await newFan(db, phone, name);
    await joinArtist(db, f.id, antonia.id);
    const c = await submit(f.id, kits[kitIdx].id, `https://www.tiktok.com/t/${phone}`, poolId);
    await approveClip(db, c.id);
    return { fan: f, clip: c };
  };
  const release = async (fanId: number) => {
    await fastForward(db, 7, fanId);
    await fastForward(db, 28, fanId);
  };

  step("New fan logs in and follows Antonia: balance 0, pending 0, membership exists");
  const fan = await newFan(db, "+40711111111", "Test Fan");
  assert.equal(await code(loginFan(db, { phone: "+40711111111", code: "9999" })), "INVALID_CODE");
  const j = await joinArtist(db, fan.id, antonia.id);
  assert.deepEqual(j, { joined: true, awarded: false, record: null });
  assert.equal((await joinArtist(db, fan.id, antonia.id)).joined, false);
  assert.equal(await balance(db, fan.id, antonia.id), 0);
  assert.equal(await pendingPoints(db, fan.id, antonia.id), 0);
  assert.equal((await q<{ n: number }>(db, "select count(*)::int n from memberships where fan_id=$1 and artist_id=$2", [fan.id, antonia.id])).n, 1);
  assert.equal(await hasActiveTier(db, fan.id, antonia.id), false);
  say("followed: balance 0, pending 0, 1 membership, no active tier");

  step("Claims bp-26: a stamp, no points; same code again adds nothing; another fan claims the same event code too");
  const other = await newFan(db, "+40722222222", "Other Fan");
  await joinArtist(db, other.id, antonia.id);
  const t1 = await claimTicket(db, fan.id, "bp-26");
  assert.equal(t1.awarded, false);
  assert.equal(t1.record, null);
  assert.equal(t1.newlyClaimed, true);
  const t2 = await claimTicket(db, fan.id, "BP26");
  assert.equal(t2.newlyClaimed, false);
  assert.equal((await claimTicket(db, other.id, "bp26")).newlyClaimed, true);
  assert.equal(await code(claimTicket(db, other.id, "BP27")), "TICKET_NOT_FOUND");
  assert.equal(await recCount(fan.id), 0);
  assert.equal(await recCount(other.id), 0);
  assert.equal((await q<{ n: number }>(db, "select count(*)::int as n from ticket_claims where code='BP26' and fan_id in ($1,$2)", [fan.id, other.id])).n, 2);
  say("one claim each (newlyClaimed true, then false; the other fan true), unknown code: TICKET_NOT_FOUND, 0 points records for both");

  step("Submits two clips on two kits, staff approve both: balance 0, pending 0");
  const clipA = await submit(fan.id, kits[0].id, "https://www.tiktok.com/t/a");
  const clipB = await submit(fan.id, kits[1].id, "https://www.tiktok.com/t/b");
  assert.equal(await code(submit(fan.id, kits[1].id, "https://www.tiktok.com/t/b")), "DUPLICATE_POST");
  const ap = await approveClip(db, clipA.id);
  assert.equal(ap.record, null);
  await approveClip(db, clipB.id);
  assert.equal(await balance(db, fan.id, antonia.id), 0);
  assert.equal(await pendingPoints(db, fan.id, antonia.id), 0);
  assert.equal(await recCount(fan.id), 0);
  say("two clips approved, 0 points records");

  step("Readings: 999 on A pays nothing; 12,000 = bonus 300 + views 5,500 (2,750 + 2,750); repeat and lower pay nothing; 4,000 on B = 2,300 more");
  const r999 = await applyViewReading(db, clipA.id, 999);
  assert.equal(r999.bonus, null);
  assert.equal(r999.records.length, 0);
  assert.equal(await recCount(fan.id), 0);
  assert.equal((await q<{ n: number }>(db, "select count(*)::int n from view_readings where clip_id=$1", [clipA.id])).n, 1);
  say("999 views: reading stored, nothing awarded");
  const r12 = await applyViewReading(db, clipA.id, 12000);
  assert.equal(r12.bonus?.delta, 300);
  const recA = await db.query<{ reason: string; base_points: number; delta: number; multiplier: number; status: string; release_stage: number }>(
    "select * from points_records where clip_id=$1 order by reason, release_stage", [clipA.id]);
  assert.deepEqual(recA.map((r) => [r.reason, r.base_points, r.delta, r.multiplier, r.status, r.release_stage]), [
    ["clip_bonus", 300, 300, 1, "pending", 7], ["views", 2750, 2750, 1, "pending", 7], ["views", 2750, 2750, 1, "pending", 28],
  ]);
  say(`clip A records: ${recA.map((r) => `${r.reason} ${r.delta}@stage${r.release_stage}/${r.status}`).join(", ")}`);
  assert.equal(await pendingPoints(db, fan.id, antonia.id), 5800);
  const again = await applyViewReading(db, clipA.id, 12000);
  assert.equal(again.bonus, null);
  assert.equal(again.records.length, 0);
  await applyViewReading(db, clipA.id, 3000); // lower
  assert.equal((await q<{ n: number }>(db, "select count(*)::int n from points_records where clip_id=$1", [clipA.id])).n, 3);
  assert.equal(await pendingPoints(db, fan.id, antonia.id), 5800);
  say("same reading again and a lower one (3,000): no new records, pending 5800");
  await applyViewReading(db, clipB.id, 4000);
  assert.equal(await pendingPoints(db, fan.id, antonia.id), 8100);
  assert.equal(await balance(db, fan.id, antonia.id), 0);
  say("B at 4,000: bonus 300 + 2,000; pending 8100, balance 0");

  step("The fan pays the membership: one payment, active tier; paying again is already:true; 20,000 on A adds exactly 2,000");
  const pay1 = await payTier(db, fan.id, antonia.id);
  const pay2 = await payTier(db, fan.id, antonia.id);
  assert.equal(pay1.already, false);
  assert.equal(pay2.already, true);
  assert.equal((pay2.payment as { id: number }).id, (pay1.payment as { id: number }).id);
  assert.equal((await q<{ n: number }>(db, "select count(*)::int n from payments where fan_id=$1", [fan.id])).n, 1);
  assert.equal((await q<{ n: number }>(db, "select count(*)::int n from tiers_held where fan_id=$1 and route='paid'", [fan.id])).n, 1);
  assert.equal(await hasActiveTier(db, fan.id, antonia.id), true);
  assert.equal(await balance(db, fan.id, antonia.id) + (await pendingPoints(db, fan.id, antonia.id)), 8100); // paying never becomes points
  say("1 payment, 1 paid tier after two calls; payment gave no points");
  await applyViewReading(db, clipA.id, 20000);
  const more = await db.query<{ base_points: number; delta: number; multiplier: number }>(
    "select * from points_records where clip_id=$1 and reason='views' and ref_id = (select max(id) from view_readings where clip_id=$1) order by id", [clipA.id]);
  assert.deepEqual(more.map((r) => [r.base_points, r.delta, r.multiplier]), [[1000, 1000, 1], [1000, 1000, 1]]);
  assert.equal(await pendingPoints(db, fan.id, antonia.id), 10100);
  say(`20,000 on A: +${more.reduce((s, r) => s + r.delta, 0)} (no multiplier); pending ${await pendingPoints(db, fan.id, antonia.id)}`);

  step("Chat is for members: a follower without a tier gets TIER_ONLY and sees no fan messages; the paying fan posts and sees it; member-only artist post is locked for the non-member");
  assert.equal(await hasActiveTier(db, other.id, antonia.id), false);
  assert.equal(await code(postFanMessage(db, other.id, antonia.id, "hello?")), "TIER_ONLY");
  await postArtistMessage(db, antonia.id, "Salut tuturor", false);
  await postArtistMessage(db, antonia.id, "Doar pentru membri", true);
  await postFanMessage(db, fan.id, antonia.id, "Salut din cameră");
  const seenMember = await listMessages(db, fan.id, antonia.id);
  assert.deepEqual(seenMember.map((m) => [m.authorType, m.body, m.locked]), [
    ["artist", "Salut tuturor", false], ["artist", "Doar pentru membri", false], ["fan", "Salut din cameră", false],
  ]);
  const seenOther = await listMessages(db, other.id, antonia.id);
  assert.deepEqual(seenOther.map((m) => [m.authorType, m.body, m.locked]), [
    ["artist", "Salut tuturor", false], ["artist", null, true],
  ]);
  say("non-member: TIER_ONLY on post; sees 2 artist posts (one locked, body null), 0 fan messages; member sees all 3");

  step("Fast-forward stage 7 for this fan only leaves another fan's pending untouched; then 7 and 28 for all: pending 0, balance 10,100");
  const twin = await clipFan("+40766666602", "Pending Twin");
  await applyViewReading(db, twin.clip.id, 12000);
  assert.equal(await pendingPoints(db, twin.fan.id, antonia.id), 5800);
  const ffOne = await fastForward(db, 7, fan.id);
  assert.equal(ffOne, 5); // bonus A, views A (x2 readings), bonus B, views B
  assert.equal(await pendingPoints(db, fan.id, antonia.id), 10100 - 5350);
  assert.equal(await pendingPoints(db, twin.fan.id, antonia.id), 5800);
  say(`fan-only stage 7: ${ffOne} records confirmed; fan pending ${await pendingPoints(db, fan.id, antonia.id)}, twin still 5800`);
  const c7 = await fastForward(db, 7);
  const c28 = await fastForward(db, 28);
  say(`all: ${c7} records at stage 7 + ${c28} at stage 28`);
  assert.equal(await pendingPoints(db, fan.id, antonia.id), 0);
  assert.equal(await pendingPoints(db, twin.fan.id, antonia.id), 0);
  assert.equal(await balance(db, fan.id, antonia.id), 10100);
  say(`balance = ${await balance(db, fan.id, antonia.id)}`);

  step("Redeem 'Poster semnat' (5,000): code, balance 5,100, stock 49; an unaffordable reward fails and changes nothing");
  const early = await q<{ id: number; stock_left: number; cost_points: number }>(db, "select * from rewards where title='Poster semnat'");
  assert.equal(early.stock_left, 50);
  assert.equal(early.cost_points, 5000);
  const r1 = await redeem(db, fan.id, early.id);
  assert.ok((r1.redemption as unknown as { code: string }).code.length > 0);
  assert.equal(await balance(db, fan.id, antonia.id), 5100);
  assert.equal((await q<{ stock_left: number }>(db, "select stock_left from rewards where id=$1", [early.id])).stock_left, 49);
  say(`code ${(r1.redemption as unknown as { code: string }).code}, balance 5100, stock 49`);
  const fest = await q<{ id: number; stock_left: number }>(db, "select * from rewards where title='Listening party la Global, cu Antonia'");
  const recsBefore = await recCount(fan.id);
  assert.equal(await code(redeem(db, fan.id, fest.id)), "NOT_ENOUGH_POINTS");
  assert.equal(await balance(db, fan.id, antonia.id), 5100);
  assert.equal(await recCount(fan.id), recsBefore);
  assert.equal((await q<{ stock_left: number }>(db, "select stock_left from rewards where id=$1", [fest.id])).stock_left, fest.stock_left);
  say("Listening party: NOT_ENOUGH_POINTS; balance, records and stock unchanged");

  step("A follower without a tier redeems 'O lună de membru': active tier route 'reward' for about a month; stock stays null; a member's reward month starts when the paid one ends");
  const buyer = await clipFan("+40766666603", "Month Buyer");
  await applyViewReading(db, buyer.clip.id, 4000); // 300 + 2,000
  await release(buyer.fan.id);
  assert.equal(await balance(db, buyer.fan.id, antonia.id), 2300);
  assert.equal(await hasActiveTier(db, buyer.fan.id, antonia.id), false);
  const month = await q<{ id: number; stock_left: number | null; stock_total: number | null; kind: string }>(db, "select * from rewards where title='O lună de membru'");
  assert.equal(month.kind, "room_month");
  assert.equal(month.stock_left, null);
  const rm = await redeem(db, buyer.fan.id, month.id);
  assert.equal(await balance(db, buyer.fan.id, antonia.id), 500);
  assert.equal(await hasActiveTier(db, buyer.fan.id, antonia.id), true);
  const held = await q<{ route: string; near_now: boolean; one_month: boolean; ends_in_days: number }>(db,
    `select route, starts_at > now() - interval '1 minute' and starts_at <= now() as near_now,
            ends_at = starts_at + interval '1 month' as one_month,
            extract(epoch from (ends_at - now()))/86400 as ends_in_days
       from tiers_held where fan_id=$1`, [buyer.fan.id]);
  assert.equal(held.route, "reward");
  assert.equal(held.near_now, true);
  assert.equal(held.one_month, true);
  assert.equal((await q<{ stock_left: number | null }>(db, "select stock_left from rewards where id=$1", [month.id])).stock_left, null);
  assert.ok((rm as { tier: unknown }).tier);
  say(`tier route=${held.route}, ends in ${Number(held.ends_in_days).toFixed(1)} days, stock still null`);
  const paidEnd = await q<{ ends_at: Date }>(db, "select ends_at from tiers_held where fan_id=$1 and route='paid'", [fan.id]);
  await redeem(db, fan.id, month.id);
  const ext = await q<{ starts_at: Date; ends_at: Date }>(db, "select * from tiers_held where fan_id=$1 and route='reward'", [fan.id]);
  assert.equal(ext.starts_at.getTime(), paidEnd.ends_at.getTime());
  assert.equal(await balance(db, fan.id, antonia.id), 5100 - 1800);
  say("member redeemed a month: reward tier starts exactly at the end of the paid tier");

  step("'Credit în magazinul Global: 50 lei' (null stock) can be redeemed twice by a fan with enough points; stock stays null");
  const shop = await clipFan("+40766666604", "Shop Fan");
  await applyViewReading(db, shop.clip.id, 100000); // 300 + 27,500
  await release(shop.fan.id);
  assert.equal(await balance(db, shop.fan.id, antonia.id), 27800);
  const code1 = await q<{ id: number; cost_points: number; stock_left: number | null; kind: string }>(db, "select * from rewards where title='Credit în magazinul Global: 50 lei'");
  assert.equal(code1.kind, "shop_credit");
  assert.equal(code1.cost_points, 5000);
  const s1 = await redeem(db, shop.fan.id, code1.id);
  const s2 = await redeem(db, shop.fan.id, code1.id);
  assert.equal(await balance(db, shop.fan.id, antonia.id), 27800 - 2 * code1.cost_points);
  assert.equal((await q<{ stock_left: number | null }>(db, "select stock_left from rewards where id=$1", [code1.id])).stock_left, null);
  assert.notEqual((s1.redemption as unknown as { code: string }).code, "");
  say(`two redemptions (${(s1.redemption as unknown as { code: string }).code}, ${(s2.redemption as unknown as { code: string }).code}), balance ${await balance(db, shop.fan.id, antonia.id)}, stock null`);

  step("'Fotografie semnată' set to stock 1 through the staff function; two fans redeem it at once: one wins, the other gets OUT_OF_STOCK and keeps their points");
  const x = await clipFan("+40733333333", "Racer X");
  const y = await clipFan("+40744444444", "Racer Y");
  for (const f of [x, y]) {
    await applyViewReading(db, f.clip.id, 6000); // 300 + 3,000
    await release(f.fan.id);
  }
  const last = await q<{ id: number; cost_points: number; stock_total: number }>(db, "select * from rewards where title='Fotografie semnată'");
  assert.equal(last.cost_points, 3000);
  await updateRewardStaff(db, last.id, { stockLeft: 1 });
  assert.equal((await q<{ stock_left: number; stock_total: number }>(db, "select * from rewards where id=$1", [last.id])).stock_left, 1);
  assert.ok((await balance(db, x.fan.id, antonia.id)) >= last.cost_points && (await balance(db, y.fan.id, antonia.id)) >= last.cost_points);
  const results = await Promise.allSettled([redeem(db, x.fan.id, last.id), redeem(db, y.fan.id, last.id)]);
  const wins = results.filter((r) => r.status === "fulfilled").length;
  const losers = results.flatMap((r, k) => (r.status === "rejected" ? [{ fan: [x.fan, y.fan][k], err: r.reason as AppError }] : []));
  assert.equal(wins, 1);
  assert.equal(losers.length, 1);
  assert.equal(losers[0].err.code, "OUT_OF_STOCK");
  assert.equal((await q<{ stock_left: number }>(db, "select stock_left from rewards where id=$1", [last.id])).stock_left, 0);
  assert.equal(await balance(db, losers[0].fan.id, antonia.id), 3300);
  say(`1 winner, loser got ${losers[0].err.code}, stock 0, loser balance still 3300`);

  step("'Piesa nouă, cu 48 de ore înainte' (limit 1 per fan): first redeem works, the second is LIMIT_REACHED and balance, stock and records are unchanged");
  const early48 = await q<{ id: number; cost_points: number; per_fan_limit: number; stock_left: number | null }>(db, "select * from rewards where title='Piesa nouă, cu 48 de ore înainte'");
  assert.equal(early48.per_fan_limit, 1);
  assert.equal(early48.cost_points, 800);
  const balBefore = await balance(db, shop.fan.id, antonia.id);
  await redeem(db, shop.fan.id, early48.id);
  assert.equal(await balance(db, shop.fan.id, antonia.id), balBefore - 800);
  const recsAfterFirst = await recCount(shop.fan.id);
  assert.equal(await code(redeem(db, shop.fan.id, early48.id)), "LIMIT_REACHED");
  assert.equal(await balance(db, shop.fan.id, antonia.id), balBefore - 800);
  assert.equal(await recCount(shop.fan.id), recsAfterFirst);
  assert.equal((await q<{ n: number }>(db, "select count(*)::int n from redemptions where fan_id=$1 and reward_id=$2", [shop.fan.id, early48.id])).n, 1);
  say(`second redeem: LIMIT_REACHED; balance still ${balBefore - 800}, 1 redemption`);

  step("Staff add concert tickets: face 150, stock 5 on the tour drop costs 15,000 points; a non-tour drop and bad numbers are refused; stock above the total raises the total");
  const tourDrop = await q<{ id: number }>(db, "select id from drops where type='tour' order by id limit 1");
  const rel = await q<{ id: number }>(db, "select id from drops where type='release' order by id limit 1");
  const tix = (await addConcertTickets(db, { dropId: tourDrop.id, venue: "Cluj-Napoca", eventDate: "2027-04-02", faceLei: 150, stock: 5 })) as
    { id: number; title: string; kind: string; shelf: string; cost_points: number; stock_total: number; stock_left: number; drop_id: number; venue: string; cost_low_lei: number; cost_high_lei: number };
  assert.equal(tix.cost_points, 15000);
  assert.equal(tix.title, "Bilet la concert: Cluj-Napoca");
  assert.deepEqual([tix.kind, tix.shelf, tix.stock_total, tix.stock_left, tix.drop_id, tix.cost_low_lei, tix.cost_high_lei], ["ticket", "show", 5, 5, tourDrop.id, 0, 150]);
  const rewardsBefore = (await q<{ n: number }>(db, "select count(*)::int n from rewards")).n;
  assert.equal(await code(addConcertTickets(db, { dropId: rel.id, venue: "X", eventDate: "2027-04-02", faceLei: 150, stock: 5 })), "BAD_REQUEST");
  assert.equal(await code(addConcertTickets(db, { dropId: tourDrop.id, venue: "X", eventDate: "2027-04-02", faceLei: 0, stock: 5 })), "BAD_REQUEST");
  assert.equal(await code(addConcertTickets(db, { dropId: tourDrop.id, venue: "X", eventDate: "2027-04-02", faceLei: 150, stock: 1.5 })), "BAD_REQUEST");
  assert.equal(await code(addConcertTickets(db, { dropId: 999999, venue: "X", eventDate: "2027-04-02", faceLei: 150, stock: 5 })), "NOT_FOUND");
  assert.equal((await q<{ n: number }>(db, "select count(*)::int n from rewards")).n, rewardsBefore);
  const up = (await updateRewardStaff(db, tix.id, { stockLeft: 8 })) as { stock_left: number; stock_total: number };
  assert.deepEqual([up.stock_left, up.stock_total], [8, 8]);
  const down = (await updateRewardStaff(db, tix.id, { stockLeft: 2, costLowLei: 10, costHighLei: 90 })) as { stock_left: number; stock_total: number; cost_low_lei: number; cost_high_lei: number };
  assert.deepEqual([down.stock_left, down.stock_total, down.cost_low_lei, down.cost_high_lei], [2, 8, 10, 90]);
  assert.equal(await code(updateRewardStaff(db, tix.id, { stockLeft: -1 })), "BAD_REQUEST");
  say("tickets: 15,000 points; non-tour drop, face 0, count 1.5 refused; stock 8 raised the total to 8");

  step("Reward cost table: totals equal the sums over this test's redemptions and points; ratios are null on a database with no redemptions");
  const eco = await rewardEconomy(db, antonia.id);
  const red = await q<{ n: number; burned: number; face: number; low: number; high: number }>(db,
    `select count(*)::int n, coalesce(sum(d.points_spent),0)::int burned, coalesce(sum(r.face_lei),0)::int face,
            coalesce(sum(r.cost_low_lei),0)::int low, coalesce(sum(r.cost_high_lei),0)::int high
       from redemptions d join rewards r on r.id=d.reward_id where r.artist_id=$1`, [antonia.id]);
  assert.ok(red.n >= 7);
  const recs = await q<{ issued: number; outstanding: number; spent: number }>(db,
    `select coalesce(sum(delta) filter (where delta>0),0)::int issued, coalesce(sum(delta),0)::int outstanding,
            coalesce(-sum(delta) filter (where reason='redeem'),0)::int spent
       from points_records where artist_id=$1 and status<>'reversed'`, [antonia.id]);
  const vw = await q<{ v: number }>(db,
    `select coalesce(sum((select total_views from view_readings v where v.clip_id=c.id order by v.id desc limit 1)),0)::int v
       from clips c where c.artist_id=$1 and c.status='approved'`, [antonia.id]);
  const T = eco.totals;
  assert.equal(T.pointsBurned, red.burned);
  assert.equal(T.pointsBurned, recs.spent);
  assert.equal(T.faceRedeemedLei, red.face);
  assert.equal(T.costLowLei, red.low);
  assert.equal(T.costHighLei, red.high);
  assert.equal(T.pointsIssued, recs.issued);
  assert.equal(T.pointsOutstanding, recs.outstanding);
  assert.equal(T.pointsOutstanding, T.pointsIssued - T.pointsBurned);
  assert.equal(T.views, vw.v);
  assert.equal(T.pointsPerLeu, 100);
  assert.equal(T.ratioLow, red.low / red.face);
  assert.equal(T.ratioHigh, red.high / red.face);
  assert.equal(T.shelfPer1000Views, (recs.issued / 100 / vw.v) * 1000);
  assert.equal(T.costPer1000ViewsLow, T.shelfPer1000Views! * T.ratioLow!);
  assert.equal(T.costPer1000ViewsHigh, T.shelfPer1000Views! * T.ratioHigh!);
  assert.equal(eco.rows.reduce((a, r) => a + r.redeemed, 0), red.n);
  const poster = eco.rows.find((r) => r.title === "Poster semnat")!;
  assert.deepEqual([poster.redeemed, poster.points_burned, poster.cost_low_total, poster.cost_high_total, poster.face_total], [1, 5000, 15, 30, 50]);
  assert.deepEqual((await buildDashboard(db, antonia.id)).rewardEconomy.totals, T);
  const fresh = await createDb();
  await seedCore(fresh);
  const empty = await rewardEconomy(fresh, (await q<{ id: number }>(fresh, "select id from artists where slug='antonia'")).id);
  assert.equal(empty.totals.ratioLow, null);
  assert.equal(empty.totals.ratioHigh, null);
  assert.equal(empty.totals.shelfPer1000Views, null);
  assert.equal(empty.totals.costPer1000ViewsLow, null);
  assert.equal(empty.totals.costPer1000ViewsHigh, null);
  assert.equal(empty.totals.pointsIssued, 0);
  say(`${red.n} redemptions: face ${red.face} lei, cost ${red.low}-${red.high} lei; empty database: ratios null`);

  step("Pool: tiny pool closes once 80% is issued; new clip POOL_CLOSED; views on earlier-approved clips still paid, issued never above the budget");
  const pool = await q<{ id: number }>(db,
    "insert into pools (artist_id,name,budget_points) values ($1,'Tiny test pool',1000) returning id", [antonia.id]);
  const p = await newFan(db, "+40755555555", "Pool Fan");
  await joinArtist(db, p.id, antonia.id);
  const pc: { id: number }[] = [];
  for (let k = 0; k < 3; k++) pc.push(await submit(p.id, kits[0].id, `https://www.tiktok.com/t/pool${k}`, pool.id));
  for (const c of pc) await approveClip(db, c.id);
  let ps = await q<{ status: string; issued_points: number }>(db, "select * from pools where id=$1", [pool.id]);
  assert.equal(ps.issued_points, 0);
  assert.equal(ps.status, "open");
  await applyViewReading(db, pc[0].id, 1000); // 300 + 500 = 800 = 80%
  ps = await q(db, "select * from pools where id=$1", [pool.id]);
  assert.equal(ps.issued_points, 800);
  assert.equal(ps.status, "closed");
  say(`reading 1,000: issued ${ps.issued_points}/1000 -> ${ps.status}`);
  assert.equal(await code(submit(p.id, kits[1].id, "https://www.tiktok.com/t/pool-late", pool.id)), "POOL_CLOSED");
  say("new clip submission: POOL_CLOSED");
  await applyViewReading(db, pc[0].id, 1400); // banded 700, 500 recorded, 200 more, pool has exactly 200
  ps = await q(db, "select * from pools where id=$1", [pool.id]);
  const paid = await q<{ s: number }>(db, "select sum(base_points)::int s from points_records where clip_id=$1 and reason='views'", [pc[0].id]);
  assert.equal(paid.s, 700);
  assert.equal(ps.issued_points, 1000);
  say(`views on an approved clip after close: views base ${paid.s}, issued ${ps.issued_points}/1000`);
  await applyViewReading(db, pc[0].id, 4000);
  const r2 = await applyViewReading(db, pc[1].id, 12000);
  assert.equal(r2.bonus, null);
  assert.equal(r2.records.length, 0);
  ps = await q(db, "select * from pools where id=$1", [pool.id]);
  assert.equal(ps.issued_points, 1000);
  assert.equal((await q<{ s: number }>(db, "select coalesce(sum(delta),0)::int s from points_records where pool_id=$1", [pool.id])).s, 1000);
  say("budget fully issued: further readings pay nothing; pool delta sum = 1000");
  const pool2 = await q<{ id: number }>(db,
    "insert into pools (artist_id,name,budget_points) values ($1,'Nearly empty pool',500) returning id", [antonia.id]);
  const tc = await clipFan("+40766666605", "Cap Fan", 1, pool2.id);
  await applyViewReading(db, tc.clip.id, 10000); // wants 300 + 5,000; the pool has 500
  const pr = await q<{ issued_points: number; budget_points: number }>(db, "select * from pools where id=$1", [pool2.id]);
  assert.equal(pr.issued_points, 500);
  assert.ok(pr.issued_points <= pr.budget_points);
  say(`pool of 500 asked for 5,300: issued ${pr.issued_points}/${pr.budget_points}`);

  step("Listening party: staff start one, joining twice records one party_joins row and awards no points");
  const jp = await newFan(db, "+40766666606", "Party Fan");
  await joinArtist(db, jp.id, antonia.id);
  const started = (await startParty(db, antonia.id, 30)) as { id: number; starts_at: Date };
  const secs = (started.starts_at.getTime() - Date.now()) / 1000;
  assert.ok(secs > 20 && secs <= 31, `starts in ${secs}s`);
  const served = (await nextParty(db, antonia.id)) as { id: number; song_length_s: number };
  assert.equal(served.id, started.id);
  assert.equal(served.song_length_s, 134); // Levitate, 2:14 (the music video's length)
  const first = await joinParty(db, jp.id, antonia.id);
  const second = await joinParty(db, jp.id, antonia.id);
  assert.deepEqual(first, { partyId: started.id, awarded: false, joined: true });
  assert.deepEqual(second, { partyId: started.id, awarded: false, joined: false });
  assert.equal((await q<{ n: number }>(db, "select count(*)::int n from party_joins where party_id=$1 and fan_id=$2", [started.id, jp.id])).n, 1);
  assert.equal(await recCount(jp.id), 0);
  assert.equal((await roomInfo(db, antonia.id)).partyFans?.joined, 1);
  assert.equal((await fanExtras(db, jp.id, antonia.id)).partyJoined, true);
  assert.equal((await fanExtras(db, fan.id, antonia.id)).partyJoined, false);
  const me = await buildMe(db, jp.id);
  assert.equal("level" in me.memberships[0], false);
  assert.equal("tierProgress" in me.memberships[0], false);
  say(`party ${started.id}: joined true then false, 1 party_joins row, 0 points records; headcount 1`);

  step("Notify me on a drop, then unnotify; repeating either changes nothing");
  const drop = await q<{ id: number }>(db, "select id from drops order by id limit 1");
  const cnt = async () => (await q<{ n: number }>(db, "select count(*)::int n from notify_requests where drop_id=$1 and fan_id=$2", [drop.id, jp.id])).n;
  assert.equal((await notifyMe(db, jp.id, drop.id)).new, true);
  assert.equal(await cnt(), 1);
  assert.equal((await notifyMe(db, jp.id, drop.id)).new, false);
  assert.equal((await unnotifyMe(db, jp.id, drop.id)).removed, true);
  assert.equal(await cnt(), 0);
  assert.equal((await unnotifyMe(db, jp.id, drop.id)).removed, false);
  assert.equal(await code(unnotifyMe(db, jp.id, 999999)), "NOT_FOUND");
  say("on -> 1 row, off -> 0 rows, off again -> still 0");

  step("Member card: numbers follow the first tier row, in order; months count distinct calendar months; a follower has none");
  const holders = async () => (await q<{ n: number }>(db, "select count(distinct fan_id)::int n from tiers_held where artist_id=$1", [antonia.id])).n;
  const before = await holders();
  const card1 = await newFan(db, "+40788880001", "Card One");
  await joinArtist(db, card1.id, antonia.id);
  await payTier(db, card1.id, antonia.id);
  const card2 = await newFan(db, "+40788880002", "Card Two");
  await joinArtist(db, card2.id, antonia.id);
  await payTier(db, card2.id, antonia.id);
  const ex1 = await fanExtras(db, card1.id, antonia.id);
  const ex2 = await fanExtras(db, card2.id, antonia.id);
  assert.equal(ex1.memberNumber, before + 1);
  assert.equal(ex2.memberNumber, before + 2);
  assert.equal(ex1.memberMonths, 1);
  assert.equal(ex2.memberMonths, 1);
  assert.ok(ex1.memberSince && ex2.memberSince && ex1.memberSince.getTime() <= ex2.memberSince.getTime());
  const exNone = await fanExtras(db, other.id, antonia.id);
  assert.deepEqual([exNone.memberNumber, exNone.memberSince, exNone.memberMonths], [null, null, null]);
  say(`Card One #${ex1.memberNumber}, Card Two #${ex2.memberNumber}, 1 month each; follower without a tier: no card`);
  const old = await newFan(db, "+40788880003", "Card Old");
  await joinArtist(db, old.id, antonia.id);
  await db.query(
    `insert into tiers_held (fan_id, artist_id, route, starts_at, ends_at) values ($1,$2,'paid',
       date_trunc('month', now()) - interval '3 months' + interval '5 days', date_trunc('month', now()) - interval '3 months' + interval '25 days')`,
    [old.id, antonia.id],
  );
  await payTier(db, old.id, antonia.id);
  const exOld = await fanExtras(db, old.id, antonia.id);
  assert.equal(exOld.memberMonths, 2);
  assert.equal(exOld.memberNumber, 1);
  assert.ok(exOld.memberSince!.getTime() < ex1.memberSince!.getTime());
  say(`a member with a paid month three months back and one now: #${exOld.memberNumber}, ${exOld.memberMonths} months`);

  step("Ticket collection: three codes of three events give three stamps with their event dates; scans award no points");
  const tf = await newFan(db, "+40788880004", "Stamp Fan");
  await joinArtist(db, tf.id, antonia.id);
  for (const c of ["BP26", "GALAXIA26", "NIBIRU26"]) assert.equal((await claimTicket(db, tf.id, c)).awarded, false);
  const stamps = (await fanExtras(db, tf.id, antonia.id)).tickets as { code: string; event_name: string; event_date: string }[];
  assert.deepEqual(stamps.map((t) => [t.code, t.event_name, t.event_date]), [
    ["NIBIRU26", "Antonia · Nibiru Center Stage", "2026-08-23"],
    ["GALAXIA26", "Antonia · Galaxia", "2026-07-18"],
    ["BP26", "Beach, Please! 2026", "2026-07-08"],
  ]);
  assert.equal(await recCount(tf.id), 0);
  assert.equal(((await buildMe(db, tf.id)).tickets as { event_date: string }[]).length, 3);
  say("3 stamps, newest first: Nibiru 2026-08-23, Galaxia 2026-07-18, Beach Please 2026-07-08; 0 points records");

  step("Voice note: a member-only voice post is locked for a follower (no body, no file) and complete for a member; bad kinds are refused");
  assert.equal(await code(postArtistMessage(db, antonia.id, "fără durată", true, { kind: "voice" })), "BAD_REQUEST");
  assert.equal(await code(postArtistMessage(db, antonia.id, "gif", true, { kind: "gif", durationS: 5 })), "BAD_REQUEST");
  const voice = (await postArtistMessage(db, antonia.id, "Cum am scris refrenul", true, { kind: "voice", mediaUrl: "/media/refren.m4a", durationS: 38 })) as { id: number };
  const asOther = (await listMessages(db, other.id, antonia.id)).find((m) => m.id === voice.id)!;
  assert.deepEqual([asOther.kind, asOther.locked, asOther.body, asOther.mediaUrl, asOther.durationS], ["voice", true, null, null, 38]);
  const asMember = (await listMessages(db, fan.id, antonia.id)).find((m) => m.id === voice.id)!;
  assert.deepEqual([asMember.kind, asMember.locked, asMember.body, asMember.mediaUrl, asMember.durationS], ["voice", false, "Cum am scris refrenul", "/media/refren.m4a", 38]);
  say("follower: voice, locked, body null, file null, 38 s; member: body and file visible");

  step("Pre-sale: follower TIER_ONLY; member gets a code, the same one again; another member a different one; not open yet / no pre-sale: PRESALE_NOT_OPEN");
  const tour = await q<{ id: number }>(db, "select id from drops where presale_at is not null and presale_at <= now() order by id limit 1");
  assert.equal(await code(revealPresale(db, other.id, tour.id)), "TIER_ONLY");
  const pc1 = await revealPresale(db, fan.id, tour.id);
  const pc1b = await revealPresale(db, fan.id, tour.id);
  const pc2 = await revealPresale(db, card1.id, tour.id);
  assert.match(pc1.code, /^ANTONIA-[A-Z2-9]{4}$/);
  assert.equal(pc1.created, true);
  assert.equal(pc1b.code, pc1.code);
  assert.equal(pc1b.created, false);
  assert.notEqual(pc2.code, pc1.code);
  assert.equal((await q<{ n: number }>(db, "select count(*)::int n from presale_codes where drop_id=$1 and fan_id=$2", [tour.id, fan.id])).n, 1);
  const raced = await Promise.all([revealPresale(db, card2.id, tour.id), revealPresale(db, card2.id, tour.id)]);
  assert.equal(raced[0].code, raced[1].code);
  const later = await q<{ id: number }>(db,
    "insert into drops (artist_id,type,title,goes_live_at,presale_at) values ($1,'tour','Pre-sale peste o zi', now() + interval '3 days', now() + interval '1 day') returning id", [antonia.id]);
  assert.equal(await code(revealPresale(db, fan.id, later.id)), "PRESALE_NOT_OPEN");
  const plain = await q<{ id: number }>(db, "select id from drops where presale_at is null order by id limit 1");
  assert.equal(await code(revealPresale(db, fan.id, plain.id)), "PRESALE_NOT_OPEN");
  assert.equal(await code(revealPresale(db, fan.id, 999999)), "NOT_FOUND");
  say(`codes ${pc1.code} (twice) and ${pc2.code}; double tap gives one code; future and missing pre-sale: PRESALE_NOT_OPEN`);

  step("Poll: follower TIER_ONLY and sees no results; a member votes once, voting again changes nothing; counts add up; POLL_CLOSED after close");
  assert.equal(await code(createPoll(db, antonia.id, { question: "doar una", options: ["a"], closesInHours: 1 })), "BAD_REQUEST");
  const poll = (await createPoll(db, antonia.id, { question: "Ce piesă vrei la final?", options: ["Levitate", "Jameia", "Iubirea mea e cu tupeu"], closesInHours: 24 })) as { id: number };
  assert.equal(await code(vote(db, other.id, poll.id, 0)), "TIER_ONLY");
  const seenByOther = (await roomPoll(db, other.id, antonia.id))!;
  assert.deepEqual([seenByOther.locked, seenByOther.counts, seenByOther.myVote, seenByOther.options.length], [true, null, null, 3]);
  assert.equal(await code(vote(db, fan.id, poll.id, 7)), "BAD_REQUEST");
  const v1 = await vote(db, fan.id, poll.id, 1);
  const v2 = await vote(db, fan.id, poll.id, 2);
  assert.deepEqual([v1.new, v1.optionIndex, v2.new, v2.optionIndex], [true, 1, false, 1]);
  await vote(db, card1.id, poll.id, 0);
  await vote(db, card2.id, poll.id, 1);
  const open = (await roomPoll(db, fan.id, antonia.id))!;
  assert.deepEqual([open.id, open.closed, open.locked, open.myVote, open.counts, open.total], [poll.id, false, false, 1, [1, 2, 0], 3]);
  assert.equal((await q<{ n: number }>(db, "select count(*)::int n from poll_votes where poll_id=$1", [poll.id])).n, 3);
  await closePoll(db, poll.id);
  assert.equal(await code(vote(db, buyer.fan.id, poll.id, 0)), "POLL_CLOSED");
  const shut = (await roomPoll(db, fan.id, antonia.id))!;
  assert.deepEqual([shut.closed, shut.counts, shut.total, shut.myVote], [true, [1, 2, 0], 3, 1]);
  assert.deepEqual((await staffPolls(db, antonia.id))[0].counts, [1, 2, 0]);
  say("follower locked; vote 1 then 2 kept 1; counts [1,2,0] total 3; after close POLL_CLOSED and counts unchanged");

  step("Q&A: follower TIER_ONLY; members ask while live (max 200 chars); one upvote each, none on your own question; answers reach members; QA_NOT_LIVE after the end");
  const session = (await startQa(db, antonia.id, "Q&A cu Antonia", 30)) as { id: number };
  assert.equal(await code(askQuestion(db, other.id, session.id, "Salut?")), "TIER_ONLY");
  assert.equal(await code(askQuestion(db, fan.id, session.id, "x".repeat(201))), "BAD_REQUEST");
  assert.equal(await code(askQuestion(db, fan.id, session.id, "   ")), "BAD_REQUEST");
  const qa1 = (await askQuestion(db, fan.id, session.id, "Când apare albumul?")) as { id: number };
  const qa2 = (await askQuestion(db, card1.id, session.id, "x".repeat(200))) as { id: number };
  assert.equal(await code(upvote(db, other.id, qa1.id)), "TIER_ONLY");
  assert.equal(await code(upvote(db, fan.id, qa1.id)), "OWN_QUESTION");
  assert.equal((await upvote(db, card1.id, qa1.id)).new, true);
  assert.equal((await upvote(db, card1.id, qa1.id)).new, false);
  assert.equal((await upvote(db, card2.id, qa1.id)).new, true);
  assert.equal((await q<{ n: number }>(db, "select count(*)::int n from qa_votes where question_id=$1", [qa1.id])).n, 2);
  const seenQa = (await roomQa(db, card1.id, antonia.id))!;
  assert.deepEqual([seenQa.live, seenQa.locked, seenQa.questions.map((x) => [x.id, x.votes, x.asker, x.mine, x.voted])], [
    true, false, [[qa1.id, 2, "Test", false, true], [qa2.id, 0, "Card", true, false]],
  ]);
  const lockedQa = (await roomQa(db, other.id, antonia.id))!;
  assert.deepEqual([lockedQa.locked, lockedQa.questions.length, lockedQa.questionCount, lockedQa.title], [true, 0, 2, "Q&A cu Antonia"]);
  await answerQuestion(db, qa1.id, "Pregătim albumul pentru primăvară.");
  assert.equal((await roomQa(db, card2.id, antonia.id))!.questions[0].answer, "Pregătim albumul pentru primăvară.");
  assert.equal((await staffQa(db, antonia.id)).questions.length, 2);
  await endQa(db, session.id);
  assert.equal(await code(askQuestion(db, fan.id, session.id, "Prea târziu?")), "QA_NOT_LIVE");
  assert.equal((await roomQa(db, fan.id, antonia.id))!.live, false);
  assert.equal((await staffQa(db, antonia.id)).session, null);
  say("2 questions, upvote counted once, own upvote refused, answer visible to members, follower sees title + count only, ask after end: QA_NOT_LIVE");

  step("Caption code: SU + 4 unambiguous characters, hashtag and suggestions come with it; a stranger gets NOT_MEMBER; a second code is a different one and the first stays valid");
  const mf = await newFan(db, "+40788000001", "Material Fan");
  assert.equal(await code(issueCaptionCode(db, mf.id, kits[0].id)), "NOT_MEMBER");
  await joinArtist(db, mf.id, antonia.id);
  const c1 = await issueCaptionCode(db, mf.id, kits[0].id);
  const c2 = await issueCaptionCode(db, mf.id, kits[0].id);
  assert.match(c1.code, /^SU[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(c1.hashtag, "#AntoniaLevitate");
  assert.equal(c1.captionSuggestions.length, 3);
  assert.notEqual(c1.code, c2.code);
  assert.equal((await q<{ n: number }>(db, "select count(*)::int n from caption_codes where fan_id=$1 and clip_id is null", [mf.id])).n, 2);
  // The material depends on which source videos are on this machine (seed.ts: materialOnThisMachine).
  const here = materialOnThisMachine();
  const plan = here.material.map((k) => ({ kind: k.kind, n: k.moments.length }));
  assert.ok(plan.some((k) => k.kind === "song"), "the music video (in git) is always seeded");
  const seeded = "status='approved' and title not like $1";
  const kitList = await db.query<{ id: number; kind: string }>(`select id, kind from kits where ${seeded} order by id`, [`${TEST_KIT}%`]);
  assert.deepEqual(kitList.map((k) => k.kind), plan.map((k) => k.kind));
  assert.deepEqual(
    (await db.query<{ n: number }>(`select count(*)::int n from kit_moments m join kits k on k.id=m.kit_id where ${seeded} group by m.kit_id order by m.kit_id`, [`${TEST_KIT}%`])).map((r) => r.n),
    plan.map((k) => k.n));
  assert.equal(
    (await q<{ n: number }>(db, "select count(*)::int n from kits where kind in ('studio','bts')")).n, 0, "no placeholder material is seeded");
  say(`codes ${c1.code} and ${c2.code} issued, ${c1.hashtag}, 3 suggestions; kits ${plan.map((k) => `${k.kind} (${k.n})`).join(", ")}`);

  step("Wrong code: someone else's code and an unknown one give CODE_INVALID; no connected account gives ACCOUNT_NOT_CONNECTED; another account's TikTok handle gives ACCOUNT_MISMATCH; foreign host gives BAD_URL");
  const stranger = await newFan(db, "+40788000002", "Stranger Fan");
  await joinArtist(db, stranger.id, antonia.id);
  await connectAccount(db, stranger.id, "tiktok", "@Stranger.Fan");
  const base = { kitId: kits[0].id, caption: "x", disclosed: true, startS: 10, endS: 20 };
  const post = (fanId: number, url: string, codeStr: string, extra: object = {}) =>
    submitClip(db, { ...base, fanId, postUrl: url, code: codeStr, ...extra });
  assert.equal(await code(post(stranger.id, "https://www.tiktok.com/@stranger.fan/video/9001", c1.code)), "CODE_INVALID");
  assert.equal(await code(post(mf.id, "https://www.tiktok.com/@material.fan/video/9001", "SUXXXX")), "CODE_INVALID");
  assert.equal(await code(post(mf.id, "https://www.tiktok.com/@material.fan/video/9001", c1.code)), "ACCOUNT_NOT_CONNECTED");
  assert.equal(await code(post(mf.id, "https://www.instagram.com/reel/abc123/", c1.code)), "ACCOUNT_NOT_CONNECTED");
  assert.equal(await code(post(mf.id, "https://example.com/video/1", c1.code)), "BAD_URL");
  assert.equal(await code(post(mf.id, "https://www.youtube.com/watch?v=abc", c1.code)), "BAD_URL");
  await connectAccount(db, mf.id, "tiktok", "@Material.Fan");
  assert.equal(await code(connectAccount(db, mf.id, "tiktok", "x")), "BAD_HANDLE");
  assert.deepEqual((await listAccounts(db, mf.id)).map((a) => [a.platform, a.handle, a.mocked]), [["tiktok", "material.fan", true]]);
  assert.equal(await code(post(mf.id, "https://www.tiktok.com/@somebody.else/video/9001", c1.code)), "ACCOUNT_MISMATCH");
  assert.equal((await q<{ n: number }>(db, "select count(*)::int n from clips where fan_id in ($1,$2)", [mf.id, stranger.id])).n, 0);
  say("CODE_INVALID x2, ACCOUNT_NOT_CONNECTED x2, BAD_URL x2, BAD_HANDLE, ACCOUNT_MISMATCH; no clip created, code unused");

  step("Bad range: shorter than 7 s, longer than the kind's max (90 s for a concert), past the end of the material, start after end: BAD_RANGE; the code stays unused");
  const url1 = "https://www.tiktok.com/@material.fan/video/9101";
  for (const [a, b] of [[10, 12], [0, 95], [2310, 2330], [30, 20]]) { // the concert is 2,324 s
    assert.equal(await code(post(mf.id, url1, c1.code, { startS: a, endS: b })), "BAD_RANGE");
  }
  assert.equal((await q<{ clip_id: number | null }>(db, "select clip_id from caption_codes where code=$1", [c1.code])).clip_id, null);
  say("4 bad ranges refused, code still unused");

  step("Valid submit: platform from the link, account handle stored, code checked (demo: found, mocked), code used once; staff say 'missing' -> approve refused (CODE_NOT_FOUND); 'found' -> approved");
  const mom = await q<{ id: number; start_s: string; end_s: string }>(db, "select * from kit_moments where kit_id=$1 order by sort limit 1", [kits[0].id]);
  const mc = (await post(mf.id, url1, c1.code, { momentId: mom.id, startS: Number(mom.start_s), endS: Number(mom.end_s), overlayText: "Antonia", lyricsOn: false })) as unknown as {
    id: number; platform: string; code_status: string; code_checked_mocked: boolean; account_handle: string; caption_code: string; moment_id: number; start_s: string;
  };
  assert.equal(mc.platform, "tiktok");
  assert.equal(mc.code_status, "found");
  assert.equal(mc.code_checked_mocked, true);
  assert.equal(mc.account_handle, "material.fan");
  assert.equal(mc.caption_code, c1.code);
  assert.equal(mc.moment_id, mom.id);
  assert.equal(Number(mc.start_s), Number(mom.start_s));
  assert.equal((await q<{ clip_id: number }>(db, "select clip_id from caption_codes where code=$1", [c1.code])).clip_id, mc.id);
  assert.equal(await code(post(mf.id, "https://www.tiktok.com/@material.fan/video/9102", c1.code)), "CODE_INVALID");
  await setCodeStatus(db, mc.id, "missing");
  assert.equal(await code(approveClip(db, mc.id)), "CODE_NOT_FOUND");
  assert.equal(await code(Promise.resolve().then(() => setCodeStatus(db, mc.id, "maybe"))), "BAD_REQUEST");
  await setCodeStatus(db, mc.id, "found");
  await approveClip(db, mc.id);
  assert.equal((await q<{ status: string }>(db, "select status from clips where id=$1", [mc.id])).status, "approved");
  assert.equal((await disconnectAccount(db, stranger.id, "tiktok")).accounts.length, 0);
  say(`clip ${mc.id}: tiktok, @${mc.account_handle}, code ${mc.caption_code} found (mocked), reuse refused, approve blocked while missing, then approved`);

  step("Simulated views, +1 day: a clip with a big potential crosses 1,000 and gets bonus + pending views; a slow one stays below and gets nothing; no release stage is crossed");
  let fast: Awaited<ReturnType<typeof clipFan>> | null = null;
  let slow: Awaited<ReturnType<typeof clipFan>> | null = null;
  for (let k = 0; k < 120 && !(fast && slow); k++) {
    const cf = await clipFan(`+4079${String(k).padStart(7, "0")}`, `Sim Fan ${k}`);
    const P = potentialViews(cf.clip.id);
    if (!fast && P >= 6000 && P <= 60000) fast = cf;
    else if (!slow && P >= 1500 && P <= 2900) slow = cf;
  }
  assert.ok(fast && slow, "found one fast and one slow clip");
  const Pf = potentialViews(fast.clip.id), Ps = potentialViews(slow.clip.id);
  const d1 = await simulateViews(db, 1);
  assert.equal(d1.simDay, 1);
  assert.deepEqual(d1.confirmedStages, []);
  const sf = d1.clips.find((c) => c.clipId === fast!.clip.id)!;
  assert.equal(sf.views, viewsAt(Pf, 1));
  assert.ok(sf.views >= 1000 && sf.newPoints >= 300);
  assert.equal(d1.clips.find((c) => c.clipId === slow!.clip.id)?.newPoints ?? 0, 0);
  const rec = (clipId: number) => db.query<{ reason: string; status: string; release_stage: number }>(
    "select reason, status, release_stage from points_records where clip_id=$1 order by id", [clipId]);
  assert.ok((await rec(fast.clip.id)).some((r) => r.reason === "clip_bonus" && r.status === "pending"));
  assert.equal((await rec(slow.clip.id)).length, 0);
  assert.equal((await q<{ source: string }>(db, "select source from view_readings where clip_id=$1 order by id desc limit 1", [fast.clip.id])).source, "simulated");
  assert.equal(await balance(db, fast.fan.id, antonia.id), 0);
  say(`day 1: fast clip ${fast.clip.id} (potential ${Pf}) at ${sf.views} views, +${sf.newPoints} pending; slow clip ${slow.clip.id} (potential ${Ps}) below 1,000, no records`);

  step("Simulated views, +7 days (day 8): the slow clip crosses 1,000 now, stage 7 records are confirmed (balance appears), stage 28 stays pending");
  const d8 = await simulateViews(db, 7);
  assert.equal(d8.simDay, 8);
  assert.deepEqual(d8.confirmedStages.map((x) => x.stage), [7]);
  assert.ok(d8.confirmedStages[0].confirmed > 0);
  assert.equal(d8.clips.find((c) => c.clipId === fast!.clip.id)!.views, viewsAt(Pf, 8));
  const slowViews = d8.clips.find((c) => c.clipId === slow!.clip.id)!;
  assert.equal(slowViews.views, viewsAt(Ps, 8));
  assert.ok(slowViews.views >= 1000 && slowViews.newPoints >= 300);
  for (const f of [fast, slow]) {
    const rs = await rec(f.clip.id);
    assert.ok(rs.some((r) => r.reason === "clip_bonus"));
    assert.ok(rs.filter((r) => r.release_stage === 7).every((r) => r.status === "confirmed"));
    assert.ok(rs.filter((r) => r.release_stage === 28).every((r) => r.status === "pending"));
    assert.ok((await balance(db, f.fan.id, antonia.id)) > 0);
    assert.ok((await pendingPoints(db, f.fan.id, antonia.id)) > 0);
  }
  say(`day 8: stage 7 confirmed (${d8.confirmedStages[0].confirmed} records), slow clip now ${slowViews.views} views, stage 28 still pending`);

  step("Simulated views, +28 days (day 36): stage 28 confirmed, every pending record released; one more day reads no clip again (the curve is flat)");
  const d36 = await simulateViews(db, 28);
  assert.equal(d36.simDay, 36);
  assert.ok(d36.confirmedStages.some((x) => x.stage === 28 && x.confirmed > 0)); // stage 7 may show too: records of clips first read in this jump
  for (const f of [fast, slow]) assert.equal(await pendingPoints(db, f.fan.id, antonia.id), 0);
  const again1 = await simulateViews(db, 1);
  assert.equal(again1.clips.length, 0);
  assert.equal(again1.simDay, 37);
  assert.equal(await code(simulateViews(db, 0)), "BAD_REQUEST");
  say("day 36: stage 28 confirmed, fast/slow fans have pending 0; day 37 reads nothing");

  step("Phone formats: 0722 333 444, +40 722-333-444, 0040722333444 and 0722.333.444 are one fan, saved as +40722333444; phone-check agrees; a fan saved earlier as 0733111222 still logs in; a junk age is left empty");
  assert.equal(await code(phoneCheck(db, "0722 333 444", "9999")), "INVALID_CODE");
  assert.deepEqual(await phoneCheck(db, "0722 333 444", "0000"), { exists: false });
  const phoneFan = await loginFan(db, { phone: "0722 333 444", code: "0000", name: "Format Fan", age: 999 });
  assert.equal(phoneFan.created, true);
  assert.equal(phoneFan.fan.phone, "+40722333444");
  assert.equal(phoneFan.fan.age, null);
  for (const p of ["+40722333444", "+40 722-333-444", "0040722333444", "0722.333.444", "40722333444"]) {
    assert.deepEqual(await phoneCheck(db, p, "0000"), { exists: true });
    const again = await loginFan(db, { phone: p, code: "0000" });
    assert.deepEqual([again.created, again.fan.id], [false, phoneFan.fan.id]);
  }
  const legacy = (await db.query<{ id: number }>("insert into fans (phone, name) values ('0733111222', 'Old Format') returning id"))[0];
  assert.deepEqual(await phoneCheck(db, "0733 111 222", "0000"), { exists: true });
  const oldFan = await loginFan(db, { phone: "0733 111 222", code: "0000" });
  assert.deepEqual([oldFan.created, oldFan.fan.id], [false, legacy.id]);
  say(`fan ${phoneFan.fan.id} reached by 6 spellings; legacy fan ${legacy.id} found by its old spelling`);

  step("Points bonus: Global sets x2 on Antonia; a clip sent now gets double VIEW points (the 300 clip bonus stays x1); a clip sent before keeps x1; x1.5 on two artists at once; bad values refused");
  const others = await db.query<{ id: number }>("select id from artists where id<>$1 order by id limit 2", [antonia.id]);
  const soon = new Date(Date.now() + 7 * 86400e3).toISOString();
  assert.equal(await code(setBoost(db, [antonia.id], 6, null)), "BAD_MULTIPLIER");
  assert.equal(await code(setBoost(db, [antonia.id], 0.5, null)), "BAD_MULTIPLIER");
  assert.equal(await code(setBoost(db, [antonia.id], 2, "2020-01-01")), "BAD_DATE");
  assert.equal(await code(setBoost(db, [], 2, null)), "BAD_ARTIST");
  await setBoost(db, [antonia.id], 2, null);
  assert.equal(await activeMultiplier(db, antonia.id), 2);
  assert.deepEqual((await roomInfo(db, antonia.id)).boost, { multiplier: 2, until: null });
  const boosted = await clipFan("+40768800001", "Boost Fan");
  assert.equal((await q<{ m: number }>(db, "select views_multiplier m from clips where id=$1", [boosted.clip.id])).m, 2);
  const rb = await applyViewReading(db, boosted.clip.id, 12000);
  assert.deepEqual([rb.bonus?.delta, rb.bonus?.multiplier], [300, 1]);
  assert.deepEqual(rb.records.map((r) => [r.base_points, r.delta, r.multiplier]), [[2750, 5500, 2], [2750, 5500, 2]]);
  say(`boosted clip ${boosted.clip.id}, 12,000 views: bonus 300 x1, views ${rb.records.map((r) => `${r.base_points}x2=${r.delta}`).join(" + ")}`);
  const preBoost = await applyViewReading(db, clipB.id, 12000); // sent before the bonus
  assert.ok(preBoost.records.length > 0 && preBoost.records.every((r) => r.multiplier === 1 && r.delta === r.base_points));
  say(`clip ${clipB.id} sent before the bonus: new view points ${preBoost.records.map((r) => r.delta).join(" + ")}, all x1`);
  const two = await setBoost(db, others.map((o) => o.id), 1.5, soon);
  assert.deepEqual(two.filter((a) => a.boost).map((a) => a.boost!.multiplier).sort(), [1.5, 1.5, 2]);
  say(`x1.5 on artists ${others.map((o) => o.id).join(", ")} until ${soon.slice(0, 10)}; Antonia still x2`);

  step("Bonus off or expired: new clips back to x1, the fan app shows no bonus; the clip sent during the bonus keeps x2; pool cap counts the multiplied points");
  await setBoost(db, [antonia.id], 1, null);
  assert.equal(await activeMultiplier(db, antonia.id), 1);
  assert.equal((await roomInfo(db, antonia.id)).boost, null);
  const after = await clipFan("+40768800002", "After Fan");
  assert.equal((await q<{ m: number }>(db, "select views_multiplier m from clips where id=$1", [after.clip.id])).m, 1);
  const postBoost = await applyViewReading(db, boosted.clip.id, 14000);
  assert.ok(postBoost.records.length > 0 && postBoost.records.every((r) => r.multiplier === 2 && r.delta === r.base_points * 2));
  say(`bonus off: new clip x1; boosted clip at 14,000 views still pays x2 (${postBoost.records.map((r) => r.delta).join(" + ")})`);
  await setBoost(db, [antonia.id], 2, soon);
  await db.query("update artists set boost_until = now() - interval '1 minute' where id=$1", [antonia.id]);
  assert.equal(await activeMultiplier(db, antonia.id), 1);
  assert.equal((await roomInfo(db, antonia.id)).boost, null);
  assert.equal((await listBoosts(db)).find((a) => a.id === antonia.id)!.boost, null);
  say("expired bonus: multiplier 1, hidden from fans and from the Global list");
  await setBoost(db, [antonia.id], 2, null);
  const bpool = await q<{ id: number }>(db,
    "insert into pools (artist_id,name,budget_points) values ($1,'Boost pool',1000) returning id", [antonia.id]);
  const capped = await clipFan("+40768800003", "Cap Fan", 0, bpool.id);
  await applyViewReading(db, capped.clip.id, 1000); // bonus 300; views base 500 x2 = 1000 > 700 left -> base 350, paid 700
  const bp = await q<{ issued_points: number }>(db, "select issued_points from pools where id=$1", [bpool.id]);
  const cv = await q<{ b: number; d: number }>(db,
    "select sum(base_points)::int b, sum(delta)::int d from points_records where clip_id=$1 and reason='views'", [capped.clip.id]);
  assert.deepEqual([bp.issued_points, cv.b, cv.d], [1000, 350, 700]);
  await setBoost(db, [antonia.id, ...others.map((o) => o.id)], 1, null);
  say(`pool 1000 with x2: bonus 300 + views ${cv.b}x2=${cv.d}, issued ${bp.issued_points}/1000; all bonuses off again`);

  console.log(`\nALL ${n} STEPS PASSED`);
}
