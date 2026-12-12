export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { artistFromCtx, handler, type Ctx } from "@/lib/http";
import { roomInfo } from "@/lib/fan-extras";

/** Public: fan count, earning rules, view bands, levels, party headcount, server time. */
export const GET = handler<Ctx<"slug">>(async (_req, ctx, db) => roomInfo(db, (await artistFromCtx(db, ctx)).id));
