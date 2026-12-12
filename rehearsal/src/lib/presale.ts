import type { Db } from "../db";
import { AppError } from "./errors";
import { hasActiveTier } from "./tiers";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I

function makeCode(prefix: string) {
  let tail = "";
  for (let i = 0; i < 4; i++) tail += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return `${prefix}-${tail}`;
}

/**
 * A member's pre-sale code for a drop: made once, the same on every later call. Members only (TIER_ONLY), and only
 * once the drop's presale_at has passed (PRESALE_NOT_OPEN).
 */
export async function revealPresale(db: Db, fanId: number, dropId: number) {
  const drop = await db.one<{ id: number; artist_id: number; open: boolean; prefix: string }>(
    `select d.id, d.artist_id, (d.presale_at is not null and d.presale_at <= now()) as open,
            coalesce(nullif(substr(regexp_replace(upper(a.name), '[^A-Z0-9]', '', 'g'), 1, 8), ''), 'PRE') as prefix
       from drops d join artists a on a.id = d.artist_id where d.id=$1`,
    [dropId],
  );
  if (!drop) throw new AppError("NOT_FOUND", "Drop not found", 404);
  if (!(await hasActiveTier(db, fanId, drop.artist_id))) throw new AppError("TIER_ONLY", "Pre-sale is for members", 403);
  if (!drop.open) throw new AppError("PRESALE_NOT_OPEN", "The pre-sale is not open yet", 403);

  for (let tries = 0; tries < 8; tries++) {
    // A double tap (or a clash on the random code) lands on `do nothing`: the existing code is read back, or a new one is drawn.
    const made = await db.query<{ code: string }>(
      "insert into presale_codes (drop_id, fan_id, code) values ($1,$2,$3) on conflict do nothing returning code",
      [dropId, fanId, makeCode(drop.prefix)],
    );
    if (made.length) return { dropId, code: made[0].code, created: true };
    const had = await db.one<{ code: string }>("select code from presale_codes where drop_id=$1 and fan_id=$2", [dropId, fanId]);
    if (had) return { dropId, code: had.code, created: false };
  }
  throw new AppError("INTERNAL", "Could not make a code", 500);
}
