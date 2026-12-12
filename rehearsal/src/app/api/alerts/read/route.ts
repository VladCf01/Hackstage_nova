export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, requireFan } from "@/lib/http";
import { markAlertsRead } from "@/lib/fan-extras";

export const POST = handler(async (_req, _ctx, db) => markAlertsRead(db, (await requireFan(db)).id));
