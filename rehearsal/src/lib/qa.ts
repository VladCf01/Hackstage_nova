import type { Db } from "../db";
import { AppError } from "./errors";
import { requireMember } from "./fans";
import { hasActiveTier } from "./tiers";

export const QA_MAX_CHARS = 200;

type SessionRow = { id: number; artist_id: number; title: string; starts_at: Date; ends_at: Date; live: boolean };
const SESSION_COLS = "s.*, (s.starts_at <= now() and s.ends_at > now()) as live";

/** Staff: a session that starts now (or at `startsAt`, for the seed) and runs `minutes`. */
export async function startQa(db: Db, artistId: number, title: string, minutes: number, startsAt?: Date) {
  const t = (title ?? "").trim();
  if (!t) throw new AppError("BAD_REQUEST", "title is required");
  if (!Number.isFinite(minutes) || minutes <= 0) throw new AppError("BAD_REQUEST", "minutes must be more than 0");
  return db.one(
    `insert into qa_sessions (artist_id, title, starts_at, ends_at)
     values ($1,$2, coalesce($3::timestamptz, now()), coalesce($3::timestamptz, now()) + ($4::text || ' seconds')::interval) returning *`,
    [artistId, t, startsAt ? startsAt.toISOString() : null, String(Math.round(minutes * 60))],
  );
}

/** Staff: ends the live session now. */
export async function endQa(db: Db, sessionId: number) {
  const r = await db.one("update qa_sessions set ends_at = now() where id=$1 and ends_at > now() returning *", [sessionId]);
  if (r) return r;
  const had = await db.one("select * from qa_sessions where id=$1", [sessionId]);
  if (!had) throw new AppError("NOT_FOUND", "Session not found", 404);
  return had;
}

/** A member asks while the session is live. */
export async function askQuestion(db: Db, fanId: number, sessionId: number, body: string) {
  const s = await db.one<SessionRow>(`select ${SESSION_COLS} from qa_sessions s where s.id=$1`, [sessionId]);
  if (!s) throw new AppError("NOT_FOUND", "Session not found", 404);
  await requireMember(db, fanId, s.artist_id);
  if (!(await hasActiveTier(db, fanId, s.artist_id))) throw new AppError("TIER_ONLY", "Q&A is for members", 403);
  if (!s.live) throw new AppError("QA_NOT_LIVE", "The Q&A is not live", 409);
  const text = (body ?? "").trim();
  if (!text) throw new AppError("BAD_REQUEST", "body is required");
  if (text.length > QA_MAX_CHARS) throw new AppError("BAD_REQUEST", `A question can have at most ${QA_MAX_CHARS} characters`);
  return db.one("insert into qa_questions (session_id, fan_id, body) values ($1,$2,$3) returning *", [sessionId, fanId, text]);
}

/** One upvote per member per question; repeating it does nothing. Not on your own question. */
export async function upvote(db: Db, fanId: number, questionId: number) {
  const q = await db.one<{ id: number; fan_id: number; artist_id: number }>(
    "select q.id, q.fan_id, s.artist_id from qa_questions q join qa_sessions s on s.id = q.session_id where q.id=$1",
    [questionId],
  );
  if (!q) throw new AppError("NOT_FOUND", "Question not found", 404);
  await requireMember(db, fanId, q.artist_id);
  if (!(await hasActiveTier(db, fanId, q.artist_id))) throw new AppError("TIER_ONLY", "Q&A is for members", 403);
  if (q.fan_id === fanId) throw new AppError("OWN_QUESTION", "You cannot upvote your own question", 409);
  const r = await db.query("insert into qa_votes (question_id, fan_id) values ($1,$2) on conflict do nothing returning fan_id", [questionId, fanId]);
  return { questionId, new: r.length > 0 };
}

/** Staff: the artist's answer; answering again replaces it. */
export async function answerQuestion(db: Db, questionId: number, answer: string) {
  const a = (answer ?? "").trim();
  if (!a) throw new AppError("BAD_REQUEST", "answer is required");
  const r = await db.one("update qa_questions set answer=$2, answered_at=now() where id=$1 returning *", [questionId, a]);
  if (!r) throw new AppError("NOT_FOUND", "Question not found", 404);
  return r;
}

type QRow = {
  id: number; fan_id: number; body: string; answer: string | null; answered_at: Date | null; created_at: Date;
  fan_name: string; votes: number; voted: boolean;
};
const questions = (db: Db, sessionId: number, fanId: number) =>
  db.query<QRow>(
    `select q.id, q.fan_id, q.body, q.answer, q.answered_at, q.created_at, f.name as fan_name,
            (select count(*)::int from qa_votes v where v.question_id = q.id) as votes,
            exists (select 1 from qa_votes v where v.question_id = q.id and v.fan_id = $2) as voted
       from qa_questions q join fans f on f.id = q.fan_id where q.session_id=$1
      order by votes desc, q.created_at, q.id`,
    [sessionId, fanId],
  );

/**
 * The room's Q&A: the live session, else the latest one. Members get the questions with answers; anyone else gets
 * the title and the question count, locked. Null when the artist never held a session.
 */
export async function roomQa(db: Db, fanId: number, artistId: number) {
  const s = await db.one<SessionRow>(
    `select ${SESSION_COLS} from qa_sessions s where s.artist_id=$1
      order by (s.starts_at <= now() and s.ends_at > now()) desc, s.starts_at desc, s.id desc limit 1`,
    [artistId],
  );
  if (!s) return null;
  const count = (await db.one<{ n: number }>("select count(*)::int as n from qa_questions where session_id=$1", [s.id]))!.n;
  const tier = await hasActiveTier(db, fanId, artistId);
  const base = { id: s.id, title: s.title, startsAt: s.starts_at, endsAt: s.ends_at, live: s.live, questionCount: count };
  if (!tier) return { ...base, locked: true, questions: [] };
  const rows = await questions(db, s.id, fanId);
  return {
    ...base,
    locked: false,
    questions: rows.map((r) => ({
      id: r.id, body: r.body, asker: r.fan_name.split(" ")[0], votes: r.votes, voted: r.voted, mine: r.fan_id === fanId,
      answer: r.answer, answeredAt: r.answered_at, createdAt: r.created_at,
    })),
  };
}

/** Staff: the live session (else none) with its questions by votes. */
export async function staffQa(db: Db, artistId: number) {
  const s = await db.one<SessionRow>(
    `select ${SESSION_COLS} from qa_sessions s where s.artist_id=$1 and s.starts_at <= now() and s.ends_at > now() order by s.id desc limit 1`,
    [artistId],
  );
  if (!s) return { session: null, questions: [] };
  const rows = await questions(db, s.id, 0);
  return {
    session: { id: s.id, title: s.title, startsAt: s.starts_at, endsAt: s.ends_at },
    questions: rows.map((r) => ({ id: r.id, body: r.body, asker: r.fan_name, votes: r.votes, answer: r.answer, createdAt: r.created_at })),
  };
}
