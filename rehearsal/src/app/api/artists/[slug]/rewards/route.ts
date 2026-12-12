export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { cookies } from "next/headers";
import { artistFromCtx, COOKIE, handler, type Ctx } from "@/lib/http";
import { balance } from "@/lib/points";
import { hasActiveTier } from "@/lib/tiers";

export const GET = handler<Ctx<"slug">>(async (_req, ctx, db) => {
  const artist = await artistFromCtx(db, ctx);
  const rewards = await db.query<{ id: number; tier_only: boolean; cost_points: number; stock_left: number | null; kind: string; per_fan_limit: number | null }>(
    `select r.*, d.title as drop_title,
            to_char(r.event_date, 'YYYY-MM-DD') as event_date
       from rewards r left join drops d on d.id = r.drop_id
      where r.artist_id=$1
      order by case r.shelf when 'label' then 0 when 'artist' then 1 when 'show' then 2 when 'top' then 3 else 4 end,
               r.cost_points, r.id`,
    [artist.id],
  );
  const fanId = Number((await cookies()).get(COOKIE)?.value);
  const known = fanId ? await db.one("select id from fans where id=$1", [fanId]) : null;
  if (!known) return { rewards };
  const mine = await db.query<{ reward_id: number; n: number }>(
    "select reward_id, count(*)::int as n from redemptions where fan_id=$1 group by reward_id", [fanId]);
  const bal = await balance(db, fanId, artist.id);
  const tier = await hasActiveTier(db, fanId, artist.id);
  return {
    balance: bal,
    hasTier: tier,
    rewards: rewards.map((r) => {
      const redeemedByMe = mine.find((m) => m.reward_id === r.id)?.n ?? 0;
      return {
      ...r,
      redeemedByMe,
      limitReached: r.per_fan_limit !== null && redeemedByMe >= r.per_fan_limit,
      affordable: bal >= r.cost_points,
      locked: r.tier_only && !tier,
      available: r.stock_left === null || r.stock_left > 0,
      };
    }),
  };
});
