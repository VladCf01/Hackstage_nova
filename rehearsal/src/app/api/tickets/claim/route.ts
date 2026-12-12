export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler, requireFan } from "@/lib/http";
import { claimTicket } from "@/lib/fans";

export const POST = handler(async (req, _ctx, db) => {
  const fan = await requireFan(db);
  return claimTicket(db, fan.id, String((await body(req)).code ?? ""));
});
