export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler, idParam, type Ctx } from "@/lib/http";
import { updateRewardStaff } from "@/lib/rewards";

/** Body may hold stockLeft (integer >= 0, or null = unlimited), costLowLei, costHighLei. */
export const PATCH = handler<Ctx<"id">>(async (req, ctx, db) => {
  const b = await body(req);
  return { reward: await updateRewardStaff(db, await idParam(ctx), b) };
});
