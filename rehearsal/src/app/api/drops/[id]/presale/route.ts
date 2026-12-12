export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, idParam, requireFan, type Ctx } from "@/lib/http";
import { revealPresale } from "@/lib/presale";

/** The member's pre-sale code for this drop (made once, the same every time). */
export const POST = handler<Ctx<"id">>(async (_req, ctx, db) => {
  const fan = await requireFan(db);
  return revealPresale(db, fan.id, await idParam(ctx));
});
