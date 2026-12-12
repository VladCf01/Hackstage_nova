export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, idParam, type Ctx } from "@/lib/http";
import { approveClip } from "@/lib/clips";

export const POST = handler<Ctx<"id">>(async (_req, ctx, db) => approveClip(db, await idParam(ctx)));
