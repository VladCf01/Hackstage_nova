export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler } from "@/lib/http";

/** Fans who have pending points, with the pending total (for the one-fan fast-forward picker). Read-only. */
export const GET = handler(async (_req, _ctx, db) => {
  const fans = await db.query(
    `select f.id, f.name, f.city, sum(r.delta)::int as pending
       from points_records r join fans f on f.id = r.fan_id
      where r.status = 'pending'
      group by f.id order by f.name, f.id`,
  );
  return { fans };
});
