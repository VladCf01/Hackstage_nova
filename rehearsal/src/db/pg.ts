/* eslint-disable @typescript-eslint/no-explicit-any */
/** Hosted Postgres (Neon) behind the same Db interface, on the `pg` package. Only loaded when DATABASE_URL is set. */
import pg from "pg";
import type { Pool, PoolClient, PoolConfig } from "pg";
import type { Db } from "./index";
import { SETTINGS_CACHE, stats } from "./shared";

const OID_INT8 = 20;
const OID_DATE = 1082;
const OID_INTERVAL = 1186;
const OID_INT8_ARRAY = 1016;

/**
 * What PGlite hands back, so no caller can tell the drivers apart:
 *  - int8 (count(*), sum(int)): a JS number when it is a safe integer, a bigint otherwise (pg default: string)
 *  - date: midnight UTC, like PGlite's `new Date(text)` (pg default: local midnight)
 * Everything else already matches: int2/int4/float as numbers, bool, timestamptz as Date, json/jsonb parsed,
 * numeric stays a string in BOTH drivers (checked, see scripts/type-parity.ts).
 */
const int8 = (x: string) => {
  const n = BigInt(x);
  return n < Number.MIN_SAFE_INTEGER || n > Number.MAX_SAFE_INTEGER ? n : Number(n);
};

export const parsers: Record<number, (text: string) => unknown> = {
  [OID_INT8]: int8,
  [OID_INT8_ARRAY]: (x) => (x === "{}" ? [] : x.slice(1, -1).split(",").map((e) => (e === "NULL" ? null : int8(e)))), // not read by the app
  [OID_DATE]: (x) => new Date(x),
  [OID_INTERVAL]: (x) => x, // pg default is an object; PGlite gives the text. Not read by the app, kept in step anyway.
};

/** Per-Pool type config (not the global pg.types, so nothing else in the process is affected). */
export const pgTypes = {
  getTypeParser: (oid: number, format?: string) =>
    parsers[oid] ?? (pg.types.getTypeParser as (o: number, f?: string) => unknown)(oid, format),
} as unknown as NonNullable<PoolConfig["types"]>;

/**
 * Connection settings from a URL. TLS is set explicitly (the URL's sslmode is dropped, because pg lets a
 * connection string override the ssl option): verified TLS for every host except localhost, off for localhost
 * or an explicit sslmode=disable.
 */
export function poolConfig(url: string): PoolConfig {
  const u = new URL(url);
  const mode = u.searchParams.get("sslmode");
  u.searchParams.delete("sslmode");
  u.searchParams.delete("uselibpqcompat");
  const local = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(u.hostname);
  const ssl = mode === "disable" || (local && !mode) ? false : { rejectUnauthorized: true };
  return {
    connectionString: u.toString(),
    ssl,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 15_000, // a sleeping Neon compute needs a few seconds to wake
    types: pgTypes,
  };
}

type Queryable = Pick<Pool | PoolClient, "query">;

const run = async (c: Queryable, sql: string, params?: unknown[]): Promise<any[]> => {
  stats.statements++;
  return (await c.query(sql, params as any[] | undefined)).rows;
};

/** Bound to ONE client inside a transaction. tx() inside it just reuses the transaction. */
function clientDb(client: PoolClient): Db {
  const self: Db & { [k: symbol]: unknown } = {
    query: (sql, params = []) => run(client, sql, params),
    one: async (sql, params = []) => (await run(client, sql, params))[0] ?? null,
    exec: async (sql) => {
      await run(client, sql);
    },
    tx: (fn) => fn(self),
    [SETTINGS_CACHE]: new Map<string, string>(),
  };
  return self;
}

function poolDb(pool: Pool): Db {
  return {
    query: (sql, params = []) => run(pool, sql, params),
    one: async (sql, params = []) => (await run(pool, sql, params))[0] ?? null,
    exec: async (sql) => {
      await run(pool, sql);
    },
    // One client for the whole transaction; always handed back (destroyed if its state is unknown).
    tx: async (fn) => {
      const client = await pool.connect();
      let broken = false;
      try {
        await run(client, "BEGIN");
        const out = await fn(clientDb(client));
        await run(client, "COMMIT");
        return out;
      } catch (e) {
        try {
          await run(client, "ROLLBACK");
        } catch {
          broken = true; // connection is gone or confused: do not return it to the pool
        }
        throw e;
      } finally {
        client.release(broken ? true : undefined);
      }
    },
  };
}

export interface PgHandle {
  db: Db;
  pool: Pool;
}

export function createPgDb(url: string): PgHandle {
  const pool = new pg.Pool(poolConfig(url));
  // An idle client dying (Neon scales to zero, network blips) must not crash the process.
  pool.on("error", (e) => console.error("pg pool: idle client error:", (e as Error).message));
  return { db: poolDb(pool), pool };
}
