export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler } from "@/lib/http";
import { artistBySlug } from "@/lib/fans";
import { listKits } from "@/lib/material";
import { createIngest, kick, listIngest } from "@/lib/ingest";

/** Material for the label team: processing jobs + every kit (with moments) for review. */
export const GET = handler(async (req, _ctx, db) => {
  const artist = await artistBySlug(db, new URL(req.url).searchParams.get("artist") ?? "antonia");
  kick(); // resumes the queue after a restart
  return { jobs: await listIngest(db, artist.id), kits: await listKits(db, artist.id, { all: true }) };
});

/** Body { title, kind: song|podcast|concert, url? }. Without url the client uploads the file next (PUT .../upload). */
export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  const artist = await artistBySlug(db, String(b.artistSlug ?? "antonia"));
  return createIngest(db, { artistId: artist.id, title: String(b.title ?? ""), kind: String(b.kind ?? ""), url: b.url ? String(b.url) : null });
});
