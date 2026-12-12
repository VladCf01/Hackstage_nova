export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler, idParam, requireFan, type Ctx } from "@/lib/http";
import { askQuestion } from "@/lib/qa";

/** Body { body }. Members only, while the session is live. */
export const POST = handler<Ctx<"id">>(async (req, ctx, db) => {
  const fan = await requireFan(db);
  return { question: await askQuestion(db, fan.id, await idParam(ctx), String((await body(req)).body ?? "")) };
});
