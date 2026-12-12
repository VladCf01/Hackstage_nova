export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, idParam, requireFan, type Ctx } from "@/lib/http";
import { notifyMe, unnotifyMe } from "@/lib/fans";

export const POST = handler<Ctx<"id">>(async (_req, ctx, db) => {
  const fan = await requireFan(db);
  return notifyMe(db, fan.id, await idParam(ctx));
});

/** Switches the request off (idempotent). Alerts already delivered stay. */
export const DELETE = handler<Ctx<"id">>(async (_req, ctx, db) => {
  const fan = await requireFan(db);
  return unnotifyMe(db, fan.id, await idParam(ctx));
});
