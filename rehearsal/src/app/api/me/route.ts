export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, requireFan } from "@/lib/http";
import { buildMe } from "@/lib/me";

export const GET = handler(async (_req, _ctx, db) => buildMe(db, (await requireFan(db)).id));
