export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler } from "@/lib/http";
import { artistBySlug } from "@/lib/fans";

/** Drops with how many fans asked to be notified and how many alerts went out (read-only). */
export const GET = handler(async (req, _ctx, db) => {
  const artist = await artistBySlug(db, new URL(req.url).searchParams.get("artist") ?? "");
  const drops = await db.query(
    `select d.id, d.type, d.title, d.goes_live_at,
            (select count(*)::int from notify_requests n where n.drop_id=d.id) as requested,
            (select count(*)::int from alerts a where a.drop_id=d.id) as alerts_sent
       from drops d where d.artist_id=$1 order by d.goes_live_at`,
    [artist.id],
  );
  return { drops };
});
