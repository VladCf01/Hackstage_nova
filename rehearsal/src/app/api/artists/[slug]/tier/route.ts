export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { artistFromCtx, handler, type Ctx } from "@/lib/http";
import { getNum } from "@/lib/settings";

/** The room membership offer from settings: price in lei and the months one payment covers. */
export const GET = handler<Ctx<"slug">>(async (_req, ctx, db) => {
  await artistFromCtx(db, ctx);
  return {
    priceLei: await getNum(db, "tier_price_lei"),
    months: await getNum(db, "tier_paid_months"),
    mocked: true,
  };
});
