export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { artistFromCtx, handler, requireFan, type Ctx } from "@/lib/http";
import { payTier } from "@/lib/tiers";

export const POST = handler<Ctx<"slug">>(async (_req, ctx, db) => {
  const fan = await requireFan(db);
  const artist = await artistFromCtx(db, ctx);
  return { ...(await payTier(db, fan.id, artist.id)), mocked: true };
});
