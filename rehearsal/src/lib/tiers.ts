import type { Db } from "../db";
import { AppError } from "./errors";
import { getNum } from "./settings";

/** "Is a paying member": any active tier row (a paid month, or a month won as a reward). */
export async function hasActiveTier(db: Db, fanId: number, artistId: number): Promise<boolean> {
  const r = await db.one(
    `select 1 from tiers_held where fan_id=$1 and artist_id=$2 and starts_at <= now() and ends_at > now() limit 1`,
    [fanId, artistId],
  );
  return !!r;
}

export async function activeTiers(db: Db, fanId: number) {
  return db.query(
    `select t.id, t.artist_id, a.slug as artist_slug, t.route, t.starts_at, t.ends_at
       from tiers_held t join artists a on a.id = t.artist_id
      where t.fan_id=$1 and t.starts_at <= now() and t.ends_at > now() order by t.ends_at desc`,
    [fanId],
  );
}

/** Mocked payment: writes a payments row and a paid tier (the membership) for `tier_paid_months`. Never becomes points. */
export async function payTier(db: Db, fanId: number, artistId: number) {
  return db.tx(async (t) => {
    const member = await t.one("select 1 from memberships where fan_id=$1 and artist_id=$2", [fanId, artistId]);
    if (!member) throw new AppError("NOT_MEMBER", "Join the room first", 403);
    // Take the fan row first: a double tap (two requests at once) waits here, then sees the first one's tier.
    await t.query("select id from fans where id=$1 for no key update", [fanId]);
    const held = await t.one(
      `select * from tiers_held where fan_id=$1 and artist_id=$2 and route='paid' and starts_at <= now() and ends_at > now()
        order by ends_at desc limit 1`,
      [fanId, artistId],
    );
    if (held) {
      const payment = await t.one("select * from payments where fan_id=$1 and artist_id=$2 order by id desc limit 1", [fanId, artistId]);
      return { payment, tier: held, already: true };
    }
    const price = await getNum(t, "tier_price_lei");
    const months = await getNum(t, "tier_paid_months");
    const payment = await t.one(
      `insert into payments (fan_id, artist_id, amount_lei, provider_ref, status, mocked)
       values ($1,$2,$3, 'MOCK-' || substr(md5(random()::text),1,8), 'paid', true) returning *`,
      [fanId, artistId, price],
    );
    const tier = await t.one(
      `insert into tiers_held (fan_id, artist_id, route, starts_at, ends_at)
       values ($1,$2,'paid', now(), now() + ($3::text || ' month')::interval) returning *`,
      [fanId, artistId, String(months)],
    );
    return { payment, tier, already: false };
  });
}
