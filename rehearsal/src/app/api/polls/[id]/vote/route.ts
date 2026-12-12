export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler, idParam, requireFan, type Ctx } from "@/lib/http";
import { vote } from "@/lib/polls";

/** Body { optionIndex }. One vote, final. */
export const POST = handler<Ctx<"id">>(async (req, ctx, db) => {
  const fan = await requireFan(db);
  return vote(db, fan.id, await idParam(ctx), Number((await body(req)).optionIndex));
});
