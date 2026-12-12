export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler } from "@/lib/http";
import { artistBySlug, startParty } from "@/lib/fans";
import { AppError } from "@/lib/errors";

/** Body { artistSlug?, inSeconds? }: a new listening party starting in inSeconds (default 30). Default artist = the first open room. */
export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  const slug = b.artistSlug ? String(b.artistSlug) : (await db.one<{ slug: string }>("select slug from artists where room_open order by id limit 1"))?.slug;
  if (!slug) throw new AppError("NOT_FOUND", "No open room", 404);
  const artist = await artistBySlug(db, slug);
  const inSeconds = b.inSeconds === undefined ? 30 : Number(b.inSeconds);
  return { party: await startParty(db, artist.id, inSeconds) };
});
