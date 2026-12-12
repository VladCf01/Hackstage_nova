export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, requireFan } from "@/lib/http";

export const GET = handler(async (_req, _ctx, db) => {
  const fan = await requireFan(db);
  return {
    redemptions: await db.query(
      `select d.id, d.code, d.status, d.points_spent, d.created_at, r.title as reward_title, r.kind
         from redemptions d join rewards r on r.id=d.reward_id where d.fan_id=$1 order by d.id desc`,
      [fan.id],
    ),
  };
});
