export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler, requireFan } from "@/lib/http";
import { connectAccount, disconnectAccount, listAccounts } from "@/lib/material";

export const GET = handler(async (_req, _ctx, db) => ({ accounts: await listAccounts(db, (await requireFan(db)).id) }));

/** Body { platform: tiktok|instagram|youtube, handle }. Mocked connect. */
export const POST = handler(async (req, _ctx, db) => {
  const fan = await requireFan(db);
  const b = await body(req);
  const account = await connectAccount(db, fan.id, String(b.platform ?? ""), b.handle);
  return { account, accounts: await listAccounts(db, fan.id) };
});

/** Body { platform }. */
export const DELETE = handler(async (req, _ctx, db) => {
  const fan = await requireFan(db);
  const b = await body(req);
  return disconnectAccount(db, fan.id, String(b.platform ?? ""));
});
