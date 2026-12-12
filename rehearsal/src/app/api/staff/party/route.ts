export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler } from "@/lib/http";
import { artistBySlug, nextParty } from "@/lib/fans";

/** The party fans see right now (or null), with the server clock, so the staff page can say starts in / live / ended. */
export const GET = handler(async (req, _ctx, db) => {
  const artist = await artistBySlug(db, new URL(req.url).searchParams.get("artist") ?? "");
  return { serverNow: new Date().toISOString(), party: await nextParty(db, artist.id) };
});
