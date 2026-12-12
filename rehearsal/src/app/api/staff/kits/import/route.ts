export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler } from "@/lib/http";
import { importAiManifest } from "@/lib/ai-import";
import { artistBySlug } from "@/lib/fans";

/**
 * Import the AI clipper's output (ai-clipper/: manifest.json or moments-<slug>.json) as a pending kit.
 * Body { manifest (object or JSON text), videoUrl, orientation?, hashtag?, posterUrl?, artistSlug? }.
 */
export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  const artist = await artistBySlug(db, String(b.artistSlug ?? "antonia"));
  return importAiManifest(db, {
    artistId: artist.id, manifest: b.manifest, videoUrl: String(b.videoUrl ?? ""),
    orientation: b.orientation as string | undefined, hashtag: b.hashtag as string | null | undefined, posterUrl: b.posterUrl as string | null | undefined,
  });
});
