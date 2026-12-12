export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, idParam, type Ctx } from "@/lib/http";
import { rejectClip } from "@/lib/clips";

export const POST = handler<Ctx<"id">>(async (_req, ctx, db) => ({ clip: await rejectClip(db, await idParam(ctx)) }));
