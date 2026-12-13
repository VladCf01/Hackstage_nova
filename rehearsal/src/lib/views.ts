import type { Db } from "../db";
import { AppError } from "./errors";
import { awardPoints } from "./points";
import { getNum, getStr } from "./settings";
import type { PointsRecord } from "./types";

/** Banded base points for a clip's TOTAL views: pro-rata inside each band, floor per band. */
export async function bandedBase(db: Db, totalViews: number): Promise<number> {
  const bands = await db.query<{ from_views: number; to_views: number | null; points_per_1000: number }>(
    "select * from view_bands order by from_views",
  );
  let sum = 0;
  for (const b of bands) {
    const top = b.to_views === null ? totalViews : Math.min(totalViews, b.to_views);
    const inBand = Math.max(0, top - b.from_views);
    sum += Math.floor((inBand * b.points_per_1000) / 1000);
  }
  return sum;
}

/**
 * Stores the reading. Pays nothing unless the clip is approved and the reading reaches `clip_min_views`.
 * Then: the one-time `clip_bonus` (first release stage) if the clip has none yet, and the difference between the
 * banded total (from zero) and the base already recorded for the clip's views, as two pending halves (release stages
 * from settings), times the artist's points bonus stamped on the clip. Both come out of the clip's pool, never beyond
 * what it has left.
 */
export async function applyViewReading(db: Db, clipId: number, totalViews: number, source = "staff") {
  if (!Number.isInteger(totalViews) || totalViews < 0) {
    throw new AppError("BAD_VIEWS", "totalViews must be a non-negative integer");
  }
  return db.tx(async (t) => {
    // The clip row stays locked until commit: a second reading for this clip waits here, then sees the first
    // one's records when it computes what is already paid. (Also serialises with approving/rejecting the clip.)
    const clip = await t.one<{ id: number; fan_id: number; artist_id: number; pool_id: number | null; status: string; views_multiplier: number }>(
      "select id, fan_id, artist_id, pool_id, status, views_multiplier from clips where id=$1 for update",
      [clipId],
    );
    if (!clip) throw new AppError("NOT_FOUND", "Clip not found", 404);
    const reading = (await t.one<{ id: number }>(
      "insert into view_readings (clip_id, total_views, source, mocked) values ($1,$2,$3,true) returning id",
      [clipId, totalViews, source],
    ))!;
    const result = { readingId: reading.id, baseTotal: 0, newBase: 0, records: [] as PointsRecord[], bonus: null as PointsRecord | null };
    if (clip.status !== "approved") return result;
    if (totalViews < (await getNum(t, "clip_min_views"))) return result;

    const [s1, s2] = (await getStr(t, "view_release_stages")).split(",").map(Number);
    // Pool budget: payments continue after the pool is closed (to new clips), until the budget is fully issued.
    // The pool row is locked: other clips of the pool pay from the same budget.
    const poolLeft = async () => {
      if (!clip.pool_id) return Infinity;
      const pool = await t.one<{ budget_points: number; issued_points: number }>(
        "select budget_points, issued_points from pools where id=$1 for update", [clip.pool_id],
      );
      return pool ? pool.budget_points - pool.issued_points : Infinity;
    };

    const hasBonus = await t.one(
      "select 1 from points_records where clip_id=$1 and reason='clip_bonus' and status <> 'reversed'", [clipId],
    );
    if (!hasBonus && (await poolLeft()) > 0) {
      const { record, created } = await awardPoints(t, {
        fanId: clip.fan_id, artistId: clip.artist_id, action: "clip_bonus", idemKey: `clip_bonus:${clipId}`,
        refType: "clip", refId: clipId, clipId, poolId: clip.pool_id, status: "pending", releaseStage: s1,
      });
      if (created) result.bonus = record;
    }

    const total = await bandedBase(t, totalViews);
    result.baseTotal = total;
    const paid = await t.one<{ s: number }>(
      `select coalesce(sum(base_points),0)::int as s from points_records
        where clip_id=$1 and reason='views' and status <> 'reversed'`,
      [clipId],
    );
    let diff = total - paid!.s;
    if (diff <= 0) return result;
    // The artist's points bonus (stamped at submission) multiplies what the fan gets and what the pool pays,
    // so the cap is in base points: base x multiplier never exceeds what the pool has left.
    const mult = clip.views_multiplier > 1 ? clip.views_multiplier : 1;
    diff = Math.min(diff, Math.floor((await poolLeft()) / mult));
    if (diff <= 0) return result;

    const half = Math.floor(diff / 2);
    const parts = [
      { stage: s1, base: half },
      { stage: s2, base: diff - half },
    ].filter((p) => p.base > 0);
    let granted = 0;
    for (const p of parts) {
      const { record } = await awardPoints(t, {
        fanId: clip.fan_id,
        artistId: clip.artist_id,
        action: "views",
        idemKey: `views:${clipId}:${reading.id}:${p.stage}`,
        refType: "view_reading",
        refId: reading.id,
        clipId,
        poolId: clip.pool_id,
        basePoints: p.base,
        multiplier: mult,
        status: "pending",
        releaseStage: p.stage,
      });
      result.records.push(record);
      granted += record.base_points;
    }
    result.newBase = granted;
    return result;
  });
}
