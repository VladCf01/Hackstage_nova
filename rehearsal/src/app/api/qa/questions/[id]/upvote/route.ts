export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, idParam, requireFan, type Ctx } from "@/lib/http";
import { upvote } from "@/lib/qa";

export const POST = handler<Ctx<"id">>(async (_req, ctx, db) => {
  const fan = await requireFan(db);
  return upvote(db, fan.id, await idParam(ctx));
});
