/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import fs from "node:fs";
import path from "node:path";
import { seed } from "./seed";
import { ensureStaffUsers } from "../lib/staffAuth";
import { joinArtist } from "../lib/fans";
import { SETTINGS_CACHE, stats } from "./shared";

/**
 * Small wrapper over Postgres. Two drivers behind one interface: PGlite (in-process, file-backed in `.pglite/`,
 * the default) and `pg` against a hosted Postgres when DATABASE_URL is set. Inside tx() the same interface is
 * bound to the transaction.
 */
export interface Db {
  query<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = any>(sql: string, params?: unknown[]): Promise<T | null>;
  exec(sql: string): Promise<void>;
  tx<R>(fn: (db: Db) => Promise<R>): Promise<R>;
}

type Runner = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;
  exec: (sql: string) => Promise<unknown>;
};

function wrap(r: Runner, pg: PGlite | null): Db {
  const self: Db & { [k: symbol]: unknown } = {
    query: async (sql, params = []) => {
      stats.statements++;
      return (await r.query(sql, params)).rows;
    },
    one: async (sql, params = []) => {
      stats.statements++;
      return (await r.query(sql, params)).rows[0] ?? null;
    },
    exec: async (sql) => {
      stats.statements++;
      await r.exec(sql);
    },
    // Already inside a transaction: just reuse it.
    tx: (fn) => (pg ? pg.transaction((t) => fn(wrap(t as unknown as Runner, null))) : fn(self)),
  };
  if (!pg) self[SETTINGS_CACHE] = new Map<string, string>(); // transaction-bound
  return self;
}

// The file is traced into the serverless bundle by outputFileTracingIncludes (next.config.ts).
const schemaPath = () => path.join(process.cwd(), "src", "db", "schema.sql");

/**
 * Creates the tables when missing, then applies the column additions that older databases lack. Every step is
 * idempotent and cheap when there is nothing to do (it only looks), so it is safe on every start.
 */
export async function ensureSchema(db: Db) {
  const t = await db.one<{ t: string | null }>("select to_regclass('public.artists')::text as t");
  if (!t?.t) {
    await db.exec(fs.readFileSync(schemaPath(), "utf8"));
    await ensureStaffUsers(db);
    return;
  }
  // songs.length_s (added with the party screen reading the song length from the server)
  const col = await db.one(
    "select 1 from information_schema.columns where table_schema='public' and table_name='songs' and column_name='length_s'",
  );
  if (!col) await db.exec("alter table songs add column if not exists length_s integer");
  await db.query("update songs set length_s = 195 where length_s is null"); // only rows that never had one

  // Points model v2: levels are gone; rewards can be unlimited and have a kind; a tier can come from a reward;
  // listening-party joins get their own table (they no longer pay points).
  await db.exec("drop table if exists levels");
  await db.exec("alter table rewards add column if not exists kind text not null default 'item'");
  await db.exec("alter table rewards alter column stock_total drop not null");
  await db.exec("alter table rewards alter column stock_left drop not null");
  const route = await db.one<{ def: string }>(
    `select pg_get_constraintdef(c.oid) as def from pg_constraint c
      where c.conrelid = 'public.tiers_held'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%route%'`,
  );
  if (route && !route.def.includes("reward")) {
    await db.exec(`alter table tiers_held drop constraint if exists tiers_held_route_check;
      alter table tiers_held add constraint tiers_held_route_check check (route in ('paid','earned','reward'))`);
  }
  await db.exec(`create table if not exists party_joins (
    party_id int not null references listening_parties(id),
    fan_id int not null references fans(id),
    joined_at timestamptz not null default now(),
    primary key (party_id, fan_id))`);
  // Old rules and settings go; the new ones are added when missing (values only matter on a database that already has data).
  await db.exec(`delete from earning_rules where action in ('clip_approved','ticket_scan','room_join','listening_join','checkin');
    insert into earning_rules (action, points, note) values ('clip_bonus', 300, 'Clip reached the view threshold') on conflict do nothing;
    delete from settings where key in ('tier_multiplier','tier_points_needed','tier_min_clips','tier_clip_cap','tier_small_cap');
    insert into settings (key, value) values ('clip_min_views', '1000') on conflict do nothing`);

  // Membership features: ticket dates, voice/video/photo posts, pre-sale codes, live polls, Q&A.
  await db.exec(`alter table tickets add column if not exists event_date date;
    alter table messages add column if not exists kind text not null default 'text' check (kind in ('text','voice','video','photo'));
    alter table messages add column if not exists media_url text;
    alter table messages add column if not exists duration_s int;
    alter table drops add column if not exists presale_at timestamptz;
    create table if not exists presale_codes (
      drop_id int not null references drops(id),
      fan_id int not null references fans(id),
      code text not null unique,
      created_at timestamptz not null default now(),
      primary key (drop_id, fan_id));
    create table if not exists polls (
      id serial primary key,
      artist_id int not null references artists(id),
      question text not null,
      options jsonb not null,
      members_only boolean not null default true,
      created_at timestamptz not null default now(),
      closes_at timestamptz not null);
    create table if not exists poll_votes (
      poll_id int not null references polls(id),
      fan_id int not null references fans(id),
      option_index int not null,
      created_at timestamptz not null default now(),
      primary key (poll_id, fan_id));
    create table if not exists qa_sessions (
      id serial primary key,
      artist_id int not null references artists(id),
      title text not null,
      starts_at timestamptz not null,
      ends_at timestamptz not null);
    create table if not exists qa_questions (
      id serial primary key,
      session_id int not null references qa_sessions(id),
      fan_id int not null references fans(id),
      body text not null,
      answer text,
      answered_at timestamptz,
      created_at timestamptz not null default now());
    create table if not exists qa_votes (
      question_id int not null references qa_questions(id),
      fan_id int not null references fans(id),
      primary key (question_id, fan_id))`);

  // Rev 5: kits are source material (moments marked by the team), clips carry the cut range and a caption code,
  // fans connect an account (mocked) so views can be read from it.
  await db.exec(`alter table kits add column if not exists kind text not null default 'song' check (kind in ('concert','studio','bts','song'));
    alter table kits add column if not exists duration_s int;
    alter table kits add column if not exists orientation text not null default 'landscape' check (orientation in ('landscape','portrait'));
    alter table kits add column if not exists sound_url text;
    alter table kits add column if not exists hashtag text;
    alter table kits add column if not exists poster_url text;
    create table if not exists kit_moments (
      id serial primary key,
      kit_id int not null references kits(id),
      start_s numeric not null,
      end_s numeric not null,
      label text not null,
      lyric text,
      sort int not null default 0);
    alter table clips add column if not exists start_s numeric;
    alter table clips add column if not exists end_s numeric;
    alter table clips add column if not exists moment_id int references kit_moments(id);
    alter table clips add column if not exists overlay_text text;
    alter table clips add column if not exists lyrics_on boolean not null default false;
    alter table clips add column if not exists caption_code text unique;
    alter table clips add column if not exists code_status text not null default 'pending' check (code_status in ('pending','found','missing'));
    alter table clips add column if not exists code_checked_mocked boolean not null default false;
    alter table clips add column if not exists account_handle text;
    alter table clips add column if not exists sim_days numeric not null default 0;
    alter table clips add column if not exists sim_potential int;
    create table if not exists ticket_claims (
      code text not null references tickets(code),
      fan_id int not null references fans(id),
      claimed_at timestamptz not null default now(),
      primary key (code, fan_id));
    create table if not exists caption_codes (
      code text primary key,
      fan_id int not null references fans(id),
      kit_id int not null references kits(id),
      created_at timestamptz not null default now(),
      clip_id int references clips(id));
    create table if not exists fan_accounts (
      id serial primary key,
      fan_id int not null references fans(id),
      platform text not null check (platform in ('tiktok','instagram','youtube')),
      handle text not null,
      connected_at timestamptz not null default now(),
      mocked boolean not null default true,
      unique (fan_id, platform));
    insert into settings (key, value) values ('clip_min_s','7'), ('clip_max_s','60'), ('caption_check','demo'), ('sim_day','0')
      on conflict do nothing`);

  // Reward shelves and cost estimates: what a reward is worth on the shelf and what it really costs the label.
  await db.exec(`alter table rewards add column if not exists shelf text not null default 'label';
    alter table rewards add column if not exists face_lei int not null default 0;
    alter table rewards add column if not exists cost_low_lei int not null default 0;
    alter table rewards add column if not exists cost_high_lei int not null default 0;
    alter table rewards add column if not exists cost_note text;
    alter table rewards add column if not exists drop_id int references drops(id);
    alter table rewards add column if not exists event_date date;
    alter table rewards add column if not exists venue text;
    alter table rewards add column if not exists per_fan_limit int;
    insert into settings (key, value) values ('points_per_leu', '100') on conflict do nothing`);

  // Styled captions: word timings per kit (design-lab).
  await db.exec("alter table kits add column if not exists caption_words jsonb not null default '[]'");
  await db.exec("alter table clips add column if not exists caption_style text");
  // Clip Studio v2 (design-lab): podcasts, precomputed assets per kit, moment kind/why/score from the picker
  await db.exec(`alter table kits add column if not exists assets text;
    alter table kits drop constraint if exists kits_kind_check;
    alter table kits add constraint kits_kind_check check (kind in ('concert','studio','bts','song','podcast'));
    alter table kit_moments add column if not exists kind text;
    alter table kit_moments add column if not exists why text;
    alter table kit_moments add column if not exists score real;
    alter table kit_moments add column if not exists layout text`);
  // Material ingest for the label team (lib/ingest.ts)
  await db.exec(`alter table kits drop constraint if exists kits_status_check;
    alter table kits add constraint kits_status_check check (status in ('pending','approved','rejected','processing','failed'));
    create table if not exists ingest_jobs (
      id serial primary key,
      kit_id int not null references kits(id),
      source_type text not null check (source_type in ('upload','url')),
      source text,
      status text not null default 'queued' check (status in ('uploading','queued','running','done','failed')),
      step text, pct real, message text, error text,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now())`);
  // Points bonus per artist (Global team): stamped on clips at submission, multiplies their view points
  await db.exec(`alter table artists add column if not exists points_multiplier double precision not null default 1;
    alter table artists add column if not exists boost_until timestamptz;
    alter table clips add column if not exists views_multiplier double precision not null default 1`);
  // Global staff accounts (zone /global, /label, /staff)
  await ensureStaffUsers(db);
}

/** No dataDir = in-memory (tests). Applies schema.sql when tables are missing. Does not seed. */
export async function createDb(dataDir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite(dataDir);
  await pg.waitReady;
  const db = wrap(pg as unknown as Runner, pg);
  await ensureSchema(db);
  return db;
}

const hosted = () => !!process.env.DATABASE_URL;

const g = globalThis as unknown as { __superurziDb?: Promise<Db>; __superurziPool?: Pool; __superurziRev?: number };

// Bump when ensureSchema gains a step. A singleton opened by an older revision (a dev server that hot-reloaded)
// runs the new steps once, instead of waiting for a restart.
const SCHEMA_REV = 14;

// Held for the length of a transaction: two instances starting at once (or a reset during a start) take turns.
const BOOTSTRAP_LOCK = 7305130401;
const lock = (t: Db) => t.query("select pg_advisory_xact_lock($1)", [BOOTSTRAP_LOCK]);

/**
 * Hosted start-up: apply schema.sql if tables are missing, seed if empty. One transaction under an advisory lock,
 * so two instances starting at once take turns: the second one waits, then finds the data and does nothing.
 */
export async function bootstrap(db: Db) {
  await db.tx(async (t) => {
    await lock(t);
    await ensureSchema(t);
    const c = await t.one<{ n: number }>("select count(*)::int as n from artists");
    if (!c || c.n === 0) await seed(t);
  });
}

/** ensureSchema on an open database; hosted under the bootstrap lock, like start-up. */
async function migrate(db: Db) {
  if (!hosted()) return ensureSchema(db);
  await db.tx(async (t) => {
    await lock(t);
    await ensureSchema(t);
  });
}

async function openHosted(): Promise<Db> {
  const { createPgDb } = await import("./pg");
  // One pool per server instance, kept on globalThis (survives dev hot reload).
  const h = createPgDb(process.env.DATABASE_URL!);
  g.__superurziPool = h.pool;
  await bootstrap(h.db);
  return h.db;
}

/** Singleton on globalThis (survives dev hot reload). Seeds when empty. PGlite file-backed, or `pg` if DATABASE_URL is set. */
export function getDb(): Promise<Db> {
  if (g.__superurziDb && g.__superurziRev !== SCHEMA_REV) {
    g.__superurziRev = SCHEMA_REV;
    const opened = g.__superurziDb;
    g.__superurziDb = opened.then(async (db) => {
      await migrate(db);
      return db;
    });
    g.__superurziDb.catch(() => {
      g.__superurziDb = opened; // keep serving the old one; the next call tries again
      g.__superurziRev = undefined;
    });
  }
  if (!g.__superurziDb) {
    g.__superurziRev = SCHEMA_REV;
    g.__superurziDb = (async () => {
      if (hosted()) return openHosted();
      const dir = process.env.PGLITE_DIR || path.join(process.cwd(), ".pglite");
      const db = await createDb(dir);
      const c = await db.one<{ n: number }>("select count(*)::int as n from artists");
      if (!c || c.n === 0) await seed(db);
      return db;
    })();
    g.__superurziDb.catch(() => {
      if (g.__superurziPool) void g.__superurziPool.end().catch(() => {});
      g.__superurziPool = undefined;
      g.__superurziDb = undefined;
    });
  }
  return g.__superurziDb;
}

/** Ends the hosted pool (scripts; a server never needs it). No-op on PGlite. */
export async function closeDb() {
  const p = g.__superurziPool;
  g.__superurziPool = undefined;
  g.__superurziDb = undefined;
  if (p) await p.end();
}

type KeptFan = {
  id: number; phone: string; name: string; city: string | null; age: number | null; tiktok_handle: string | null;
  created_at: Date; artists: number[];
};

/** Real (non-seed) fans with the rooms they were in, read before a wipe. */
async function keptFans(t: Db): Promise<KeptFan[]> {
  const fans = await t.query<Omit<KeptFan, "artists">>(
    "select id, phone, name, city, age, tiktok_handle, created_at from fans where is_seed = false order by id",
  );
  const out: KeptFan[] = [];
  for (const f of fans) {
    const m = await t.query<{ artist_id: number }>("select artist_id from memberships where fan_id=$1 order by joined_at", [f.id]);
    out.push({ ...f, artists: m.map((r) => r.artist_id) });
  }
  return out;
}

/** After the reseed: the same fans back with the SAME ids (the login cookie is the fan id), joined again the normal way. */
async function restoreFans(t: Db, fans: KeptFan[]) {
  for (const f of fans) {
    await t.query(
      `insert into fans (id, phone, name, city, age, tiktok_handle, is_seed, created_at)
       values ($1,$2,$3,$4,$5,$6,false,$7)`,
      [f.id, f.phone, f.name, f.city, f.age, f.tiktok_handle, f.created_at],
    );
  }
  // explicit ids do not move the serial: next new fan must come after the highest id
  await t.query("select setval(pg_get_serial_sequence('fans','id'), (select max(id) from fans))");
  for (const f of fans) {
    for (const artistId of f.artists) await joinArtist(t, f.id, artistId); // the usual joining points again
  }
}

/**
 * Wipe everything and reseed. With keepFans the real fans (is_seed = false) survive with their ids and rooms, and
 * get the joining points again; everything else of theirs is gone. Hosted: one transaction under the bootstrap
 * lock, so a failure leaves the old data in place (PGlite: one transaction too).
 */
export async function resetDb(db: Db, opts: { keepFans?: boolean } = {}): Promise<{ keptFans: number }> {
  return db.tx(async (t) => {
    if (hosted()) await lock(t);
    const kept = opts.keepFans ? await keptFans(t) : [];
    if (!hosted()) {
      await t.exec("drop schema public cascade; create schema public;");
    } else {
      await t.exec(`do $$ declare r record; begin
        for r in select tablename from pg_tables where schemaname = 'public' loop
          execute format('drop table if exists public.%I cascade', r.tablename);
        end loop; end $$;`);
    }
    await ensureSchema(t);
    await seed(t);
    await restoreFans(t, kept);
    return { keptFans: kept.length };
  });
}
