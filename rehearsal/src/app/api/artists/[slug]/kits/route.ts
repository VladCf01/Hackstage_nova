export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { artistFromCtx, handler, type Ctx } from "@/lib/http";
import { listKits } from "@/lib/material";

export const GET = handler<Ctx<"slug">>(async (_req, ctx, db) => {
  const artist = await artistFromCtx(db, ctx);
  return { kits: await listKits(db, artist.id) };
});
