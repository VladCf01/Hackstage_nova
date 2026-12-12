export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, idParam, type Ctx } from "@/lib/http";
import { retryIngest } from "@/lib/ingest";

export const POST = handler<Ctx<"id">>(async (_req, ctx, db) => retryIngest(db, await idParam(ctx)));
