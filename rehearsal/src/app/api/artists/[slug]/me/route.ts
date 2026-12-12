export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { artistFromCtx, handler, requireFan, type Ctx } from "@/lib/http";
import { fanExtras } from "@/lib/fan-extras";

/** The fan's rank, drops they asked to hear about, party status and all alerts for this artist. */
export const GET = handler<Ctx<"slug">>(async (_req, ctx, db) => {
  const fan = await requireFan(db);
  return fanExtras(db, fan.id, (await artistFromCtx(db, ctx)).id);
});
