export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { cookies } from "next/headers";
import { artistFromCtx, COOKIE, handler, type Ctx } from "@/lib/http";
import { balance } from "@/lib/points";
import { hasActiveTier } from "@/lib/tiers";

export const GET = handler<Ctx<"slug">>(async (_req, ctx, db) => {
  const artist = await artistFromCtx(db, ctx);
  const rewards = await db.query<{ tier_only: boolean; cost_points: number; stock_left: number | null; kind: string }>(
    "select * from rewards where artist_id=$1 order by cost_points, id",
    [artist.id],
  );
  const fanId = Number((await cookies()).get(COOKIE)?.value);
  const known = fanId ? await db.one("select id from fans where id=$1", [fanId]) : null;
  if (!known) return { rewards };
  const bal = await balance(db, fanId, artist.id);
  const tier = await hasActiveTier(db, fanId, artist.id);
  return {
    balance: bal,
    hasTier: tier,
    rewards: rewards.map((r) => ({
      ...r,
      affordable: bal >= r.cost_points,
      locked: r.tier_only && !tier,
      available: r.stock_left === null || r.stock_left > 0,
    })),
  };
});
