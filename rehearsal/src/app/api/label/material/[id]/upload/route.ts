export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 900; // big uploads (an hour of 1080p is a few GB)
import { handler, idParam, type Ctx } from "@/lib/http";
import { receiveUpload } from "@/lib/ingest";

/** Raw file body (streamed to disk). Header x-filename keeps the extension. */
export const PUT = handler<Ctx<"id">>(async (req, ctx, db) =>
  receiveUpload(db, await idParam(ctx), req.body, decodeURIComponent(req.headers.get("x-filename") ?? "video.mp4")));
