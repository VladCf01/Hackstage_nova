export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler } from "@/lib/http";
import { getStr } from "@/lib/settings";

/** Every approved clip with its latest total views and points (read-only), plus the release stages for fast-forward. */
export const GET = handler(async (_req, _ctx, db) => {
  const clips = await db.query(
    `select c.id, c.kit_id, k.title as kit_title, c.caption, c.platform, c.post_url, c.caption_code, c.code_status, c.sim_days::float as sim_days, c.sim_potential,
            f.name as fan_name, f.city as fan_city,
            coalesce((select total_views from view_readings v where v.clip_id=c.id order by v.id desc limit 1),0)::int as latest_views,
            coalesce((select sum(delta) from points_records r where r.clip_id=c.id and r.status='pending'),0)::int as points_pending,
            coalesce((select sum(delta) from points_records r where r.clip_id=c.id and r.status='confirmed'),0)::int as points_confirmed
       from clips c join fans f on f.id=c.fan_id join kits k on k.id=c.kit_id
      where c.status='approved' order by c.id desc`,
  );
  const stages = (await getStr(db, "view_release_stages")).split(",").map(Number);
  return { clips, stages, simDay: Number(await getStr(db, "sim_day")) };
});
