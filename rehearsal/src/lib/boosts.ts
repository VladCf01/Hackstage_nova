import type { Db } from "../db";
import { AppError } from "./errors";

/**
 * Points bonus per artist, set by the Global team (e.g. x2 for an artist with a smaller fan base).
 * Only VIEW points are multiplied, and only for clips submitted while the bonus is active: the multiplier is
 * stamped on the clip at submission (clips.views_multiplier), so turning the bonus off later does not change
 * what an earlier clip earns, and an older clip never gains from a new bonus.
 */
export const MAX_MULTIPLIER = 5;

export interface Boost { multiplier: number; until: string | null }

/** The artist's multiplier right now: 1 when off or expired. */
export async function activeMultiplier(db: Db, artistId: number): Promise<number> {
  const a = await db.one<{ m: number }>(
    `select case when points_multiplier > 1 and (boost_until is null or boost_until > now()) then points_multiplier else 1 end as m
       from artists where id=$1`,
    [artistId],
  );
  return a?.m ?? 1;
}

/** The bonus as the fan app shows it: null when off or expired. */
export function boostOf(r: { points_multiplier: number; boost_until: string | Date | null }): Boost | null {
  if (!(r.points_multiplier > 1)) return null;
  const until = r.boost_until ? new Date(r.boost_until) : null;
  if (until && until.getTime() <= Date.now()) return null;
  return { multiplier: r.points_multiplier, until: until ? until.toISOString() : null };
}

/** Every artist with its bonus, for the Global team. */
export async function listBoosts(db: Db) {
  const rows = await db.query<{ id: number; slug: string; name: string; room_open: boolean; points_multiplier: number; boost_until: string | null; fans: number }>(
    `select a.id, a.slug, a.name, a.room_open, a.points_multiplier, a.boost_until,
            (select count(*)::int from memberships m where m.artist_id=a.id) as fans
       from artists a order by a.room_open desc, a.id`,
  );
  return rows.map((r) => ({ id: r.id, slug: r.slug, name: r.name, roomOpen: r.room_open, fans: r.fans, boost: boostOf(r) }));
}

/** Sets (multiplier > 1) or turns off (multiplier 1) the bonus of one or more artists. */
export async function setBoost(db: Db, artistIds: unknown, multiplier: unknown, until: unknown) {
  const ids = Array.isArray(artistIds) ? artistIds : [artistIds];
  if (!ids.length || !ids.every((x) => Number.isInteger(x) && (x as number) > 0)) {
    throw new AppError("BAD_ARTIST", "Pick at least one artist");
  }
  const m = Number(multiplier);
  if (!Number.isFinite(m) || m < 1 || m > MAX_MULTIPLIER) {
    throw new AppError("BAD_MULTIPLIER", `The multiplier must be between 1 and ${MAX_MULTIPLIER}`);
  }
  const mult = Math.round(m * 100) / 100;
  let end: Date | null = null;
  if (until !== null && until !== undefined && until !== "") {
    end = new Date(String(until));
    if (Number.isNaN(end.getTime())) throw new AppError("BAD_DATE", "The end date is not valid");
    if (end.getTime() <= Date.now()) throw new AppError("BAD_DATE", "The end date must be in the future");
  }
  const found = await db.query<{ id: number }>(
    `update artists set points_multiplier=$2, boost_until=$3 where id = any($1::int[]) returning id`,
    [ids, mult, mult > 1 ? end : null],
  );
  if (found.length !== ids.length) throw new AppError("NOT_FOUND", "Artist not found", 404);
  return listBoosts(db);
}
