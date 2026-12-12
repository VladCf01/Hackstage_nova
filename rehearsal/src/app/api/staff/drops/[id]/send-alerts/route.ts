export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, idParam, type Ctx } from "@/lib/http";
import { sendDropAlerts } from "@/lib/fans";

export const POST = handler<Ctx<"id">>(async (_req, ctx, db) => sendDropAlerts(db, await idParam(ctx)));
