export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler } from "@/lib/http";
import { createKit, listKits } from "@/lib/material";
import { AppError } from "@/lib/errors";
import { artistBySlug } from "@/lib/fans";

const num = (v: unknown) => (v === undefined || v === null || v === "" ? null : Number(v));

export const GET = handler(async (req, _ctx, db) => {
  const artist = await artistBySlug(db, new URL(req.url).searchParams.get("artist") ?? "antonia");
  return { kits: await listKits(db, artist.id, { all: true }) };
});

/** Body { title, kind, videoUrl, durationS, orientation, soundUrl, hashtag, posterUrl, songId?, artistSlug? }. Created approved. */
export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  const artist = await artistBySlug(db, String(b.artistSlug ?? "antonia"));
  const durationS = num(b.durationS);
  if (durationS !== null && !Number.isFinite(durationS)) throw new AppError("BAD_REQUEST", "durationS must be a number");
  const kit = await createKit(db, {
    artistId: artist.id, title: String(b.title ?? ""), kind: String(b.kind ?? ""), videoUrl: String(b.videoUrl ?? ""),
    durationS, orientation: b.orientation, soundUrl: b.soundUrl, hashtag: b.hashtag, posterUrl: b.posterUrl, songId: num(b.songId),
  });
  return { kit };
});
