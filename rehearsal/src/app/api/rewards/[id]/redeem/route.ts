export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, idParam, requireFan, type Ctx } from "@/lib/http";
import { redeem } from "@/lib/rewards";

export const POST = handler<Ctx<"id">>(async (_req, ctx, db) => {
  const fan = await requireFan(db);
  return redeem(db, fan.id, await idParam(ctx));
});
