/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Runs the app's database code against a real hosted Postgres through the `pg` wrapper. Run with `npm run pg-check`.
 *
 * SAFETY: it WIPES the app's tables (it does not use a throwaway schema: Neon's pooled endpoint ignores
 * per-connection search_path, so a reset is the honest way). It therefore refuses to run unless
 *   1. DATABASE_URL is set,
 *   2. PG_CHECK_WIPE=yes is set (you are saying this database is meant for this app and may be emptied),
 *   3. every table in schema "public" is one of this app's tables (anything else = abort, nothing touched).
 * It ends by resetting to the normal seeded demo state.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bootstrap, closeDb, ensureSchema, getDb, resetDb, type Db } from "../src/db";
import { createPgDb } from "../src/db/pg";
import { seedCore } from "../src/db/seed";
import { stats } from "../src/db/shared";
import { AppError } from "../src/lib/errors";
import { approveClip, submitClip } from "../src/lib/clips";
import { connectAccount, issueCaptionCode } from "../src/lib/material";
import { claimTicket, joinArtist, joinParty, loginFan, notifyMe } from "../src/lib/fans";
import { redeem } from "../src/lib/rewards";
import { applyViewReading } from "../src/lib/views";
import { balance } from "../src/lib/points";
import { buildMe } from "../src/lib/me";
import { runLoop } from "./loop-steps";

/** Submit through the real flow: connected account, fresh caption code, a valid range. */
async function sub(db: Db, fanId: number, kitId: number, url: string) {
  await connectAccount(db, fanId, "tiktok", `fan.${fanId}`);
  const { code } = await issueCaptionCode(db, fanId, kitId);
  return submitClip(db, { fanId, kitId, postUrl: url, disclosed: true, code, startS: 10, endS: 20 });
}

const results: [string, boolean, string][] = [];
async function check(name: string, fn: () => Promise<string | void>) {
  const t0 = Date.now();
  try {
    const note = (await fn()) ?? "";
    results.push([name, true, note]);
    console.log(`PASS  ${name}  (${Date.now() - t0} ms) ${note}`);
  } catch (e) {
    results.push([name, false, String((e as Error).message ?? e).split("\n")[0]]);
    console.log(`FAIL  ${name}\n      ${(e as Error).stack?.split("\n").slice(0, 4).join("\n      ")}`);
  }
}

const one = async <T>(db: Db, sql: string, p: unknown[] = []) => (await db.one<T>(sql, p))!;
const settle = (ps: Promise<unknown>[]) => Promise.allSettled(ps);
const failedCodes = (rs: PromiseSettledResult<unknown>[]) =>
  rs.flatMap((r) => (r.status === "rejected" ? [r.reason instanceof AppError ? r.reason.code : `RAW:${(r.reason as Error).message}`] : []));

async function wipe(db: Db) {
  await db.exec(`do $$ declare r record; begin
    for r in select tablename from pg_tables where schemaname = 'public' loop
      execute format('drop table if exists public.%I cascade', r.tablename);
    end loop; end $$;`);
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  if (process.env.PG_CHECK_WIPE !== "yes") {
    throw new Error("This check empties the app's tables. Set PG_CHECK_WIPE=yes if this database is meant for this app.");
  }
  const schemaSql = fs.readFileSync(path.join(process.cwd(), "src", "db", "schema.sql"), "utf8");
  const ours = new Set([...schemaSql.matchAll(/create table (\w+)/g)].map((m) => m[1]));

  const A = createPgDb(process.env.DATABASE_URL);
  const B = createPgDb(process.env.DATABASE_URL);
  try {
    const tables = (await A.db.query<{ tablename: string }>("select tablename from pg_tables where schemaname='public'")).map((r) => r.tablename);
    const foreign = tables.filter((t) => !ours.has(t));
    if (foreign.length) throw new Error(`Refusing: schema public holds tables that are not this app's (${foreign.slice(0, 5).join(", ")}). Nothing was changed.`);

    await check("connect + server answers", async () => {
      const r = await one<{ v: number; t: Date }>(A.db, "select 1::int as v, now() as t");
      assert.equal(r.v, 1);
      assert.ok(r.t instanceof Date);
    });

    await check("two instances starting at once on an empty database: schema once, seed once", async () => {
      await wipe(A.db);
      stats.statements = 0;
      const t0 = Date.now();
      await Promise.all([bootstrap(A.db), bootstrap(B.db)]);
      const ms = Date.now() - t0;
      const c = await one<any>(A.db, "select (select count(*) from artists) as artists, (select count(*) from fans) as fans, (select count(*) from earning_rules) as rules");
      assert.equal(c.artists, 9);
      assert.equal(c.rules, 5);
      assert.equal(c.fans, 30);
      return `(${ms} ms, ${stats.statements} statements for both; ${c.fans} fans, ${c.artists} artists)`;
    });

    await check("value types come back as under PGlite", async () => {
      const r = await one<any>(
        A.db,
        `select count(*) as c8, sum(delta) as s8, count(*)::int as c4, now() as ts, (select caption_options from kits order by id limit 1) as j,
                (select room_open from artists where slug='antonia') as b, (select multiplier from points_records order by id limit 1) as f,
                '2026-01-02'::date as d, 1.50::numeric as n
           from points_records`,
      );
      assert.equal(typeof r.c8, "number");
      assert.equal(typeof r.s8, "number");
      assert.equal(typeof r.c4, "number");
      assert.ok(r.ts instanceof Date);
      assert.ok(Array.isArray(r.j) && typeof r.j[0] === "string");
      assert.equal(r.b, true);
      assert.equal(typeof r.f, "number");
      assert.equal(r.d.toISOString(), "2026-01-02T00:00:00.000Z");
      assert.equal(r.n, "1.50"); // numeric is a string under PGlite too
    });

    await check("ten loop steps through pg (schema + seedCore, no demo fans)", async () => {
      await wipe(A.db);
      await ensureSchema(A.db);
      await seedCore(A.db);
      await runLoop(A.db);
    });

    // ---- concurrency: each of these runs two requests at the same moment on two pool connections ----
    const db = A.db;
    const antonia = await one<{ id: number }>(db, "select id from artists where slug='antonia'");
    const kits = await db.query<{ id: number }>("select id from kits where status='approved' order by id");
    const mk = async (phone: string) => (await loginFan(db, { phone, code: "0000", name: "Race " + phone })).fan;

    // (was a daily check-in race; check-in was removed in the split model, so the same unique-key race runs on joining)
    await check("race: joining the same room twice at once: one membership, no error", async () => {
      for (let k = 0; k < 5; k++) {
        const fresh = await mk(`+4070000020${k}`);
        const rs = await settle([joinArtist(db, fresh.id, antonia.id), joinArtist(db, fresh.id, antonia.id)]);
        assert.deepEqual(failedCodes(rs), []);
        const n = (await one<{ n: number }>(db, "select count(*)::int n from memberships where fan_id=$1 and artist_id=$2", [fresh.id, antonia.id])).n;
        assert.equal(n, 1);
        const created = rs.filter((r) => r.status === "fulfilled" && (r.value as any).joined).length;
        assert.equal(created, 1);
      }
    });

    await check("race: two view readings for one clip: the band is paid once", async () => {
      const f = await mk("+40700000111");
      await joinArtist(db, f.id, antonia.id);
      const clip = (await sub(db, f.id, kits[2].id, "https://www.tiktok.com/t/race-views")) as { id: number };
      await approveClip(db, clip.id);
      const rs = await settle([applyViewReading(db, clip.id, 12000), applyViewReading(db, clip.id, 12000), applyViewReading(db, clip.id, 12000)]);
      assert.deepEqual(failedCodes(rs), []);
      const paid = (await one<{ s: number }>(db, "select coalesce(sum(base_points),0)::int s from points_records where clip_id=$1 and reason='views'", [clip.id])).s;
      assert.equal(paid, 5500); // 10,000 x 500/1000 + 2,000 x 250/1000, once
      const rs2 = await settle([applyViewReading(db, clip.id, 20000), applyViewReading(db, clip.id, 30000)]);
      assert.deepEqual(failedCodes(rs2), []);
      const paid2 = (await one<{ s: number }>(db, "select coalesce(sum(base_points),0)::int s from points_records where clip_id=$1 and reason='views'", [clip.id])).s;
      assert.equal(paid2, 10000); // banded(30,000) = 10,000 x 500/1000 + 20,000 x 250/1000, paid once in total
    });

    await check("race: ticket double tap (same fan) and two fans for one code", async () => {
      const a = await mk("+40700000121");
      const b = await mk("+40700000122");
      await joinArtist(db, a.id, antonia.id);
      await joinArtist(db, b.id, antonia.id);
      const before = await balance(db, a.id, antonia.id);
      let rs = await settle([claimTicket(db, a.id, "BP26"), claimTicket(db, a.id, "BP26")]);
      assert.deepEqual(failedCodes(rs), []);
      assert.equal(rs.filter((r) => r.status === "fulfilled" && (r.value as any).awarded).length, 1);
      assert.equal((await balance(db, a.id, antonia.id)) - before, 1000);
      rs = await settle([claimTicket(db, a.id, "BP25"), claimTicket(db, b.id, "BP25")]);
      assert.deepEqual(failedCodes(rs), ["TICKET_TAKEN"]);
      assert.equal((await one<{ n: number }>(db, "select count(*)::int n from points_records where idem_key='ticket:BP25'")).n, 1);
    });

    await check("race: join double tap, party join double tap, notify double tap, login double tap", async () => {
      const f = (await loginFan(db, { phone: "+40700000131", code: "0000", name: "Tap" })).fan;
      let rs = await settle([joinArtist(db, f.id, antonia.id), joinArtist(db, f.id, antonia.id)]);
      assert.deepEqual(failedCodes(rs), []);
      assert.equal((await one<{ n: number }>(db, "select count(*)::int n from memberships where fan_id=$1", [f.id])).n, 1);
      assert.equal((await one<{ n: number }>(db, "select count(*)::int n from points_records where fan_id=$1 and reason='room_join'", [f.id])).n, 1);
      rs = await settle([joinParty(db, f.id, antonia.id), joinParty(db, f.id, antonia.id)]);
      assert.deepEqual(failedCodes(rs), []);
      assert.equal((await one<{ n: number }>(db, "select count(*)::int n from points_records where fan_id=$1 and reason='listening_join'", [f.id])).n, 1);
      const drop = await one<{ id: number }>(db, "select id from drops order by id limit 1");
      rs = await settle([notifyMe(db, f.id, drop.id), notifyMe(db, f.id, drop.id)]);
      assert.deepEqual(failedCodes(rs), []);
      assert.equal((await one<{ n: number }>(db, "select count(*)::int n from notify_requests where fan_id=$1", [f.id])).n, 1);
      const phone = "+40700000132";
      const lr = await settle([loginFan(db, { phone, code: "0000", name: "L" }), loginFan(db, { phone, code: "0000", name: "L" })]);
      assert.deepEqual(failedCodes(lr), []);
      assert.equal((await one<{ n: number }>(db, "select count(*)::int n from fans where phone=$1", [phone])).n, 1);
    });

    await check("race: same post link submitted twice: one clip, one DUPLICATE_POST", async () => {
      const f = await mk("+40700000141");
      await joinArtist(db, f.id, antonia.id);
      const rs = await settle([0, 1].map(() => sub(db, f.id, kits[0].id, "https://www.tiktok.com/t/race-dup")));
      assert.deepEqual(failedCodes(rs), ["DUPLICATE_POST"]);
      assert.equal((await one<{ n: number }>(db, "select count(*)::int n from clips where post_url='https://www.tiktok.com/t/race-dup'")).n, 1);
    });

    await check("race: one fan redeems two rewards at once with points for one: exactly one wins", async () => {
      const f = await mk("+40700000151");
      await joinArtist(db, f.id, antonia.id);
      for (const c of ["BP25", "BP26", "GALAXIA26"]) await claimTicket(db, f.id, c); // 100 + 3000
      await db.query(
        `insert into points_records (fan_id, artist_id, delta, base_points, reason, status, idem_key)
         values ($1,$2,2000,2000,'test_topup','confirmed',$3)`,
        [f.id, antonia.id, `topup:${f.id}`],
      ); // 5100 in total: Intrare devreme (4000) or Numele tau in generic (5000), not both
      const rw = await db.query<{ id: number }>("select id from rewards where title in ('Intrare devreme','Numele tău în generic') order by id");
      const rs = await settle([redeem(db, f.id, rw[0].id), redeem(db, f.id, rw[1].id)]);
      assert.equal(rs.filter((r) => r.status === "fulfilled").length, 1);
      assert.deepEqual(failedCodes(rs), ["NOT_ENOUGH_POINTS"]);
      assert.ok((await balance(db, f.id)) >= 0);
    });

    await check("race: /api/me three times for a fan who has met the tier: one earned tier", async () => {
      const f = await mk("+40700000161");
      await joinArtist(db, f.id, antonia.id);
      const c1 = (await sub(db, f.id, kits[0].id, "https://www.tiktok.com/t/tier-1")) as { id: number };
      const c2 = (await sub(db, f.id, kits[1].id, "https://www.tiktok.com/t/tier-2")) as { id: number };
      await approveClip(db, c1.id);
      await approveClip(db, c2.id);
      // enough points this month (2 clips x capped 2000) written directly, so no tier exists yet
      for (const c of [c1, c2]) {
        await db.query(
          `insert into points_records (fan_id, artist_id, delta, base_points, reason, status, idem_key, clip_id)
           values ($1,$2,2000,2000,'test_topup','confirmed',$3,$4)`,
          [f.id, antonia.id, `topup:${f.id}:${c.id}`, c.id],
        );
      }
      assert.equal((await one<{ n: number }>(db, "select count(*)::int n from tiers_held where fan_id=$1", [f.id])).n, 0);
      const rs = await settle([buildMe(db, f.id), buildMe(db, f.id), buildMe(db, f.id)]);
      assert.deepEqual(failedCodes(rs), []);
      assert.equal((await one<{ n: number }>(db, "select count(*)::int n from tiers_held where fan_id=$1", [f.id])).n, 1);
    });

    await check("resetDb on the hosted path: full seed, same data as bootstrap", async () => {
      stats.statements = 0;
      const t0 = Date.now();
      await resetDb(A.db);
      const ms = Date.now() - t0;
      const c = await one<any>(db, "select (select count(*) from fans) as fans, (select count(*) from clips) as clips, (select count(*) from points_records) as recs, (select count(*) from redemptions) as reds");
      assert.equal(c.fans, 30);
      assert.ok(c.clips > 0 && c.recs > 0);
      return `(${ms} ms, ${stats.statements} statements; ${c.fans} fans, ${c.clips} clips, ${c.recs} point records, ${c.reds} redemptions)`;
    });

    await check("getDb() (the singleton the app uses) opens against the seeded database without seeding again", async () => {
      const before = await one<{ n: number }>(db, "select count(*)::int n from fans");
      stats.statements = 0;
      const app = await getDb();
      const after = await one<{ n: number }>(app, "select count(*)::int n from fans");
      assert.equal(after.n, before.n);
      return `(${stats.statements} statements to start)`;
    });
  } finally {
    await closeDb();
    await A.pool.end();
    await B.pool.end();
  }

  const failed = results.filter((r) => !r[1]);
  console.log(`\n${failed.length ? "FAIL" : "PASS"}: ${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error("\nABORTED:", (e as Error).message);
  process.exit(1);
});
