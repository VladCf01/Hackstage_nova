export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler } from "@/lib/http";
import { artistBySlug } from "@/lib/fans";
import { startQa, staffQa } from "@/lib/qa";

/** The live session with its questions by votes. */
export const GET = handler(async (req, _ctx, db) => {
  const artist = await artistBySlug(db, new URL(req.url).searchParams.get("artist") ?? "");
  return staffQa(db, artist.id);
});

/** Body { artistSlug, title, minutes }: a session that starts now. */
export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  const artist = await artistBySlug(db, String(b.artistSlug ?? ""));
  return { session: await startQa(db, artist.id, String(b.title ?? ""), Number(b.minutes)) };
});
