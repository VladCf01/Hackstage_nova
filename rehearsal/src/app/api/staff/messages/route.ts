export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler } from "@/lib/http";
import { artistBySlug, postArtistMessage } from "@/lib/fans";

export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  const artist = await artistBySlug(db, String(b.artistSlug ?? ""));
  return {
    message: await postArtistMessage(db, artist.id, String(b.body ?? ""), !!b.tierOnly, {
      kind: b.kind === undefined ? "text" : String(b.kind),
      mediaUrl: b.mediaUrl ? String(b.mediaUrl) : null,
      durationS: b.durationS === undefined || b.durationS === "" ? null : Number(b.durationS),
    }),
  };
});
