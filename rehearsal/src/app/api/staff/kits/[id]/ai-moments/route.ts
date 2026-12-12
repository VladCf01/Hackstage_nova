export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120; // one Claude call over a full transcript
import { handler, idParam, type Ctx } from "@/lib/http";
import { aiMomentsForKit } from "@/lib/aiMoments";

/** Re-marks the kit's moments with AI (Claude, rubric by kind). Replaces the existing moments. */
export const POST = handler<Ctx<"id">>(async (_req, ctx, db) => aiMomentsForKit(db, await idParam(ctx)));
