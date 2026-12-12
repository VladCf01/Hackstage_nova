export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler } from "@/lib/http";
import { requireStaff } from "@/lib/staffAuth";

export const GET = handler(async (req, _ctx, db) => ({ user: await requireStaff(db, req) }));
