export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler, idParam, type Ctx } from "@/lib/http";
import { setSimPotential } from "@/lib/material";

/** Body { views: number | null }: how many views the view simulator takes this clip to; null = the default. */
export const POST = handler<Ctx<"id">>(async (req, ctx, db) => ({ clip: await setSimPotential(db, await idParam(ctx), (await body(req)).views) }));
