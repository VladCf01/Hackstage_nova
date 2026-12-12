export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler, idParam, type Ctx } from "@/lib/http";
import { applyViewReading } from "@/lib/views";

export const POST = handler<Ctx<"id">>(async (req, ctx, db) =>
  applyViewReading(db, await idParam(ctx), Number((await body(req)).totalViews)),
);
