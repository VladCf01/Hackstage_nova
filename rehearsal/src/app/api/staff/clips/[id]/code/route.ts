export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler, idParam, type Ctx } from "@/lib/http";
import { setCodeStatus } from "@/lib/material";

/** Body { status: "found" | "missing" }. */
export const POST = handler<Ctx<"id">>(async (req, ctx, db) => ({ clip: await setCodeStatus(db, await idParam(ctx), String((await body(req)).status ?? "")) }));
