export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler } from "@/lib/http";
import { artistBySlug } from "@/lib/fans";
import { buildDashboard } from "@/lib/dashboard";

export const GET = handler(async (req, _ctx, db) => {
  const artist = await artistBySlug(db, new URL(req.url).searchParams.get("artist") ?? "");
  return { artist, ...(await buildDashboard(db, artist.id)) };
});
