export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler } from "@/lib/http";
import { simulateViews } from "@/lib/material";

/** Body { days }. Advances the demo clock; every approved clip gets its views for its age. */
export const POST = handler(async (req, _ctx, db) => simulateViews(db, Number((await body(req)).days)));
