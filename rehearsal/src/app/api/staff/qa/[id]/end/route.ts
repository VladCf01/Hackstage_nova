export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, idParam, type Ctx } from "@/lib/http";
import { endQa } from "@/lib/qa";

export const POST = handler<Ctx<"id">>(async (_req, ctx, db) => ({ session: await endQa(db, await idParam(ctx)) }));
