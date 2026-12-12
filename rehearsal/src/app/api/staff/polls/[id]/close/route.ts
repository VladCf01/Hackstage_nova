export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, idParam, type Ctx } from "@/lib/http";
import { closePoll } from "@/lib/polls";

export const POST = handler<Ctx<"id">>(async (_req, ctx, db) => ({ poll: await closePoll(db, await idParam(ctx)) }));
