/* eslint-disable @typescript-eslint/no-explicit-any */
import { cookies } from "next/headers";
import { getDb, type Db } from "../db";
import { AppError } from "./errors";
import { artistBySlug } from "./fans";
import type { Fan } from "./types";

export const COOKIE = "fan_id";
export type Ctx<K extends string = never> = { params: Promise<Record<K, string>> };

/** Wraps a route: opens the db, turns AppError into {error:{code,message}}, plain objects into JSON. */
export function handler<C = unknown>(fn: (req: Request, ctx: C, db: Db) => Promise<unknown>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      const out = await fn(req, ctx, await getDb());
      return out instanceof Response ? out : Response.json(out ?? {});
    } catch (e) {
      if (e instanceof AppError) return Response.json({ error: { code: e.code, message: e.message } }, { status: e.status });
      console.error(e);
      return Response.json({ error: { code: "INTERNAL", message: (e as Error).message ?? "Server error" } }, { status: 500 });
    }
  };
}

export async function body(req: Request): Promise<Record<string, any>> {
  try {
    return (await req.json()) ?? {};
  } catch {
    return {};
  }
}

export async function requireFan(db: Db): Promise<Fan> {
  const id = Number((await cookies()).get(COOKIE)?.value);
  const fan = id ? await db.one<Fan>("select * from fans where id=$1", [id]) : null;
  if (!fan) throw new AppError("UNAUTHENTICATED", "Log in first", 401);
  return fan;
}

export async function artistFromCtx(db: Db, ctx: Ctx<"slug">) {
  return artistBySlug(db, (await ctx.params).slug);
}

export async function idParam(ctx: Ctx<"id">): Promise<number> {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) throw new AppError("BAD_REQUEST", "Bad id");
  return id;
}
