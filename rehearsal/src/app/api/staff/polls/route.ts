export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler } from "@/lib/http";
import { artistBySlug } from "@/lib/fans";
import { createPoll, staffPolls } from "@/lib/polls";

export const GET = handler(async (req, _ctx, db) => {
  const artist = await artistBySlug(db, new URL(req.url).searchParams.get("artist") ?? "");
  return { polls: await staffPolls(db, artist.id) };
});

/** Body { artistSlug, question, options: string[2-4], closesInHours, membersOnly? }. */
export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  const artist = await artistBySlug(db, String(b.artistSlug ?? ""));
  return {
    poll: await createPoll(db, artist.id, {
      question: String(b.question ?? ""), options: b.options, closesInHours: Number(b.closesInHours),
      membersOnly: b.membersOnly === undefined ? true : !!b.membersOnly,
    }),
  };
});
