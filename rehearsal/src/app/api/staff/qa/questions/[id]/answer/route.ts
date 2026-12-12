export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler, idParam, type Ctx } from "@/lib/http";
import { answerQuestion } from "@/lib/qa";

/** Body { answer }. */
export const POST = handler<Ctx<"id">>(async (req, ctx, db) => ({
  question: await answerQuestion(db, await idParam(ctx), String((await body(req)).answer ?? "")),
}));
