export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler } from "@/lib/http";

export const GET = handler(async (_req, _ctx, db) => {
  const clips = await db.query(
    `select c.*, c.start_s::float as start_s, c.end_s::float as end_s, f.name as fan_name, f.city as fan_city, k.title as kit_title
       from clips c join fans f on f.id=c.fan_id join kits k on k.id=c.kit_id
      where c.status='submitted' order by c.id`,
  );
  const kits = await db.query("select * from kits where status='pending' order by id");
  return { clips, kits };
});
