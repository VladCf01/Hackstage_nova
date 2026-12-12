export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, idParam, type Ctx } from "@/lib/http";
import { deleteMoment } from "@/lib/material";

export const DELETE = handler<Ctx<"id">>(async (_req, ctx, db) => deleteMoment(db, await idParam(ctx)));
