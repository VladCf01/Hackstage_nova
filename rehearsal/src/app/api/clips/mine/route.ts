export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, requireFan } from "@/lib/http";

export const GET = handler(async (_req, _ctx, db) => {
  const fan = await requireFan(db);
  const clips = await db.query(
    `select c.id, c.kit_id, k.title as kit_title, c.caption, c.lyric_line, c.platform, c.post_url, c.disclosed,
            c.status, c.submitted_at, c.reviewed_at,
            c.start_s::float as start_s, c.end_s::float as end_s, c.moment_id, c.overlay_text, c.lyrics_on, c.caption_style,
            c.caption_code, c.code_status, c.account_handle, c.views_multiplier,
            (select total_views from view_readings v where v.clip_id=c.id order by v.id desc limit 1) as latest_views,
            coalesce((select sum(delta) from points_records r where r.clip_id=c.id and r.status='pending'),0)::int as points_pending,
            coalesce((select sum(delta) from points_records r where r.clip_id=c.id and r.status='confirmed'),0)::int as points_confirmed
       from clips c join kits k on k.id=c.kit_id where c.fan_id=$1 order by c.id desc`,
    [fan.id],
  );
  return { clips };
});
