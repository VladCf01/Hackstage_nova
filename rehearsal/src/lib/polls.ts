import type { Db } from "../db";
import { AppError } from "./errors";
import { requireMember } from "./fans";
import { hasActiveTier } from "./tiers";

type PollRow = {
  id: number; artist_id: number; question: string; options: string[]; members_only: boolean;
  created_at: Date; closes_at: Date; closed: boolean;
};

const POLL_COLS = "p.*, (p.closes_at <= now()) as closed";

async function counts(db: Db, pollId: number, n: number) {
  const rows = await db.query<{ option_index: number; n: number }>(
    "select option_index, count(*)::int as n from poll_votes where poll_id=$1 group by option_index",
    [pollId],
  );
  const out = new Array<number>(n).fill(0);
  for (const r of rows) if (r.option_index >= 0 && r.option_index < n) out[r.option_index] = r.n;
  return out;
}

/** Staff: a new poll with 2-4 options, closing in `closesInHours` (fractions allowed). */
export async function createPoll(
  db: Db, artistId: number,
  p: { question: string; options: string[]; closesInHours: number; membersOnly?: boolean },
) {
  const question = (p.question ?? "").trim();
  const options = (Array.isArray(p.options) ? p.options : []).map((o) => String(o ?? "").trim()).filter(Boolean);
  if (!question) throw new AppError("BAD_REQUEST", "question is required");
  if (options.length < 2 || options.length > 4) throw new AppError("BAD_REQUEST", "a poll needs 2 to 4 options");
  const hours = Number(p.closesInHours);
  if (!Number.isFinite(hours) || hours <= 0) throw new AppError("BAD_REQUEST", "closesInHours must be more than 0");
  return db.one(
    `insert into polls (artist_id, question, options, members_only, closes_at)
     values ($1,$2,$3::jsonb,$4, now() + ($5::text || ' seconds')::interval) returning *`,
    [artistId, question, JSON.stringify(options), p.membersOnly ?? true, String(Math.round(hours * 3600))],
  );
}

/** Staff: closes the poll now (a poll that already closed stays as it was). */
export async function closePoll(db: Db, pollId: number) {
  const r = await db.one("update polls set closes_at = now() where id=$1 and closes_at > now() returning *", [pollId]);
  if (r) return r;
  const had = await db.one("select * from polls where id=$1", [pollId]);
  if (!had) throw new AppError("NOT_FOUND", "Poll not found", 404);
  return had;
}

/**
 * One vote per fan, final: voting again changes nothing and returns the first vote.
 * Members only when the poll says so (TIER_ONLY); a closed poll is POLL_CLOSED.
 */
export async function vote(db: Db, fanId: number, pollId: number, optionIndex: number) {
  const poll = await db.one<PollRow>(`select ${POLL_COLS} from polls p where p.id=$1`, [pollId]);
  if (!poll) throw new AppError("NOT_FOUND", "Poll not found", 404);
  await requireMember(db, fanId, poll.artist_id);
  if (poll.members_only && !(await hasActiveTier(db, fanId, poll.artist_id))) throw new AppError("TIER_ONLY", "This poll is for members", 403);
  if (poll.closed) throw new AppError("POLL_CLOSED", "This poll is closed", 409);
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= poll.options.length) {
    throw new AppError("BAD_REQUEST", "Unknown option");
  }
  const ins = await db.query(
    "insert into poll_votes (poll_id, fan_id, option_index) values ($1,$2,$3) on conflict do nothing returning fan_id",
    [pollId, fanId, optionIndex],
  );
  if (ins.length) return { pollId, optionIndex, new: true };
  const had = await db.one<{ option_index: number }>("select option_index from poll_votes where poll_id=$1 and fan_id=$2", [pollId, fanId]);
  return { pollId, optionIndex: had!.option_index, new: false };
}

/**
 * What the room shows: the newest open poll, else the newest closed one, else null. Counts and the fan's own vote
 * only for those who may see results (members, or anyone when the poll is open to all).
 */
export async function roomPoll(db: Db, fanId: number, artistId: number) {
  const poll = await db.one<PollRow>(
    `select ${POLL_COLS} from polls p where p.artist_id=$1 order by (p.closes_at > now()) desc, p.id desc limit 1`,
    [artistId],
  );
  if (!poll) return null;
  const tier = await hasActiveTier(db, fanId, artistId);
  const locked = poll.members_only && !tier;
  const mine = await db.one<{ option_index: number }>("select option_index from poll_votes where poll_id=$1 and fan_id=$2", [poll.id, fanId]);
  const c = locked ? null : await counts(db, poll.id, poll.options.length);
  return {
    id: poll.id,
    question: poll.question,
    options: poll.options,
    membersOnly: poll.members_only,
    closesAt: poll.closes_at,
    closed: poll.closed,
    locked,
    myVote: locked ? null : (mine?.option_index ?? null),
    counts: c,
    total: c ? c.reduce((a, b) => a + b, 0) : null,
  };
}

/** Staff: every poll of the artist, newest first, with counts. */
export async function staffPolls(db: Db, artistId: number) {
  const rows = await db.query<PollRow>(`select ${POLL_COLS} from polls p where p.artist_id=$1 order by p.id desc`, [artistId]);
  const out = [];
  for (const p of rows) {
    const c = await counts(db, p.id, p.options.length);
    out.push({
      id: p.id, question: p.question, options: p.options, membersOnly: p.members_only, closesAt: p.closes_at, closed: p.closed,
      counts: c, total: c.reduce((a, b) => a + b, 0),
    });
  }
  return out;
}
