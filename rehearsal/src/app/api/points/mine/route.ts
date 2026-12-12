export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, requireFan } from "@/lib/http";

export const GET = handler(async (_req, _ctx, db) => {
  const fan = await requireFan(db);
  return {
    records: await db.query(
      `select id, artist_id, delta, base_points, multiplier, reason, status, release_stage, clip_id, created_at
         from points_records where fan_id=$1 order by id desc limit 200`,
      [fan.id],
    ),
  };
});
