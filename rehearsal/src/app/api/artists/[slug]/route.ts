export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { artistFromCtx, handler, type Ctx } from "@/lib/http";
import { nextParty } from "@/lib/fans";

export const GET = handler<Ctx<"slug">>(async (_req, ctx, db) => {
  const artist = await artistFromCtx(db, ctx);
  const song = await db.one("select * from songs where artist_id=$1 order by id limit 1", [artist.id]);
  const pool = await db.one(
    `select id, name, sponsor_name, status, budget_points, issued_points, (budget_points - issued_points) as points_left
       from pools where artist_id=$1 order by (status='open') desc, id limit 1`,
    [artist.id],
  );
  const drops = await db.query("select * from drops where artist_id=$1 order by goes_live_at", [artist.id]);
  return { artist, roomOpen: artist.room_open, song, pool, nextParty: await nextParty(db, artist.id), drops };
});
