import type { Db } from "../db";
import { AppError } from "./errors";
import { getNum } from "./settings";
import type { PointsRecord } from "./types";

export interface AwardInput {
  fanId: number;
  artistId: number;
  action: string; // earning_rules.action, also stored as the reason
  idemKey: string;
  refType?: string | null;
  refId?: number | null;
  clipId?: number | null;
  poolId?: number | null;
  basePoints?: number; // overrides the rule (views)
  multiplier?: number; // the artist's points bonus stamped on the clip (views only); delta = base x multiplier
  status?: "pending" | "confirmed";
  releaseStage?: number | null;
}

export async function awardPoints(
  db: Db,
  i: AwardInput,
): Promise<{ record: PointsRecord; created: boolean }> {
  return db.tx(async (t) => {
    const existing = await t.one<PointsRecord>("select * from points_records where idem_key=$1", [i.idemKey]);
    if (existing) return { record: existing, created: false };

    let base = i.basePoints;
    if (base === undefined) {
      const rule = await t.one<{ points: number }>("select points from earning_rules where action=$1", [i.action]);
      if (!rule) throw new AppError("NO_RULE", `No earning rule for '${i.action}'`, 500);
      base = rule.points;
    }
    const mult = i.multiplier && i.multiplier > 1 ? i.multiplier : 1;
    let delta = Math.round(base * mult);
    if (i.poolId) {
      // What the pool is charged (delta) can never exceed what it has left. The row lock makes concurrent
      // awards from the same pool take turns. When capped, base shrinks with it (delta = base x multiplier).
      const pool = await t.one<{ budget_points: number; issued_points: number }>(
        "select budget_points, issued_points from pools where id=$1 for update",
        [i.poolId],
      );
      if (pool) {
        const left = Math.max(0, pool.budget_points - pool.issued_points);
        if (delta > left) {
          base = Math.floor(left / mult);
          delta = left;
        }
      }
    }
    // Two requests with the same idem_key at once: the unique index lets one insert win; the other waits for
    // it to commit, inserts nothing, and re-reads the winner's record. No unique-violation error, one record.
    const inserted = await t.one<PointsRecord>(
      `insert into points_records
         (fan_id, artist_id, delta, base_points, multiplier, reason, ref_type, ref_id, clip_id, pool_id,
          status, release_stage, idem_key)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       on conflict (idem_key) do nothing returning *`,
      [
        i.fanId, i.artistId, delta, base, mult, i.action, i.refType ?? null, i.refId ?? null,
        i.clipId ?? null, i.poolId ?? null, i.status ?? "confirmed", i.releaseStage ?? null, i.idemKey,
      ],
    );
    if (!inserted) {
      const winner = await t.one<PointsRecord>("select * from points_records where idem_key=$1", [i.idemKey]);
      return { record: winner!, created: false };
    }
    const record = inserted;

    if (i.poolId) {
      const pool = await t.one<{ budget_points: number; issued_points: number }>(
        "update pools set issued_points = issued_points + $2 where id=$1 returning budget_points, issued_points",
        [i.poolId, delta],
      );
      const pct = await getNum(t, "pool_close_pct");
      if (pool && pool.issued_points * 100 >= pool.budget_points * pct) {
        await t.query("update pools set status='closed' where id=$1", [i.poolId]);
      }
    }
    await t.query("update fans set last_activity_at = now() where id=$1", [i.fanId]);
    return { record, created: true };
  });
}

/** Confirmed balance. With artistId: with that artist only. */
export async function balance(db: Db, fanId: number, artistId?: number): Promise<number> {
  const r = await db.one<{ s: number }>(
    `select coalesce(sum(delta),0)::int as s from points_records
      where fan_id=$1 and status='confirmed' and ($2::int is null or artist_id=$2)`,
    [fanId, artistId ?? null],
  );
  return r!.s;
}

export async function pendingPoints(db: Db, fanId: number, artistId?: number): Promise<number> {
  const r = await db.one<{ s: number }>(
    `select coalesce(sum(delta),0)::int as s from points_records
      where fan_id=$1 and status='pending' and ($2::int is null or artist_id=$2)`,
    [fanId, artistId ?? null],
  );
  return r!.s;
}

/** Top fans by confirmed points earned (positive deltas) with the artist. */
export async function leaderboard(db: Db, artistId: number, limit?: number) {
  const n = limit ?? (await getNum(db, "leaderboard_size"));
  const rows = await db.query<{ fan_id: number; name: string; city: string | null; is_seed: boolean; points: number }>(
    `select f.id as fan_id, f.name, f.city, f.is_seed, sum(r.delta)::int as points
       from points_records r join fans f on f.id = r.fan_id
      where r.artist_id=$1 and r.status='confirmed' and r.delta > 0
      group by f.id order by points desc, f.id limit $2`,
    [artistId, n],
  );
  return rows.map((r, k) => ({
    rank: k + 1,
    fanId: r.fan_id,
    name: r.name,
    city: r.city,
    isSeed: r.is_seed,
    points: r.points,
  }));
}

/** Confirms the pending records of a release stage (time-travel for the demo); only one fan's when fanId is given. */
export async function fastForward(db: Db, stage: number, fanId?: number): Promise<number> {
  const rows = await db.query(
    `update points_records set status='confirmed'
      where status='pending' and release_stage=$1 and ($2::int is null or fan_id=$2) returning id`,
    [stage, fanId ?? null],
  );
  return rows.length;
}
