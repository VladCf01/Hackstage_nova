import type { Db } from "../db";
import { SETTINGS_CACHE } from "../db/shared";
import { AppError } from "./errors";

/** Inside a transaction (the Db object carries a cache) a setting is read once, not per call. */
export async function getStr(db: Db, key: string): Promise<string> {
  const cache = (db as unknown as Record<symbol, Map<string, string> | undefined>)[SETTINGS_CACHE];
  const hit = cache?.get(key);
  if (hit !== undefined) return hit;
  const r = await db.one<{ value: string }>("select value from settings where key = $1", [key]);
  if (!r) throw new AppError("MISSING_SETTING", `Setting '${key}' is not configured`, 500);
  cache?.set(key, r.value);
  return r.value;
}

export async function getNum(db: Db, key: string): Promise<number> {
  return Number(await getStr(db, key));
}
