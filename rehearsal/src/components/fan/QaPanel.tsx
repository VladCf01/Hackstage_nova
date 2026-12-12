"use client";
import { useState } from "react";
import { ArrowBigUp, Lock, Send } from "lucide-react";
import { api } from "@/lib/client";
import { clockText, useNow } from "./clock";
import { btnPink, btnPrimary, Card, field, TierTag } from "./ui";
import { num } from "./ro";
import type { Act, QaView } from "./types";

/** Seconds left in a live session on the server clock; 0 once it is over. */
export function qaSecondsLeft(qa: QaView | null, now: number) {
  if (!qa || !qa.live) return 0;
  return Math.max(0, Math.floor((new Date(qa.endsAt).getTime() - now) / 1000));
}

/** Banner above the section switch: shown only while a session is live. */
export function QaBanner({ qa, onOpen, member }: { qa: QaView | null; onOpen: () => void; member: boolean }) {
  const now = useNow(1000);
  const left = qaSecondsLeft(qa, now);
  if (!qa || left <= 0) return null;
  return (
    <section className="rounded-2xl border border-accent bg-[#10150a] p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.14em] text-accent">
          <span className="size-2 rounded-full bg-accent fan-pulse" aria-hidden /> Q&amp;A live
        </p>
        <p className="font-display text-[15px] font-bold tabular-nums">{clockText(left)}</p>
      </div>
      <p className="mt-2 font-display text-[19px] font-bold leading-tight">{qa.title}</p>
      <button onClick={onOpen} className={`${btnPrimary} mt-4 w-full`}>{member ? "Pune o întrebare" : "Deschide Q&A"}</button>
    </section>
  );
}

export function QaSection({ qa, act, goPass, artistName }: { qa: QaView | null; act: Act; goPass: () => void; artistName: string }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const now = useNow(1000);
  if (!qa) return null;
  const live = qaSecondsLeft(qa, now) > 0;

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const r = await act(() => api(`/api/qa/sessions/${qa.id}/questions`, "POST", { body }));
      if (r) setText("");
    } finally {
      setBusy(false);
    }
  };
  const up = (id: number) => act(() => api(`/api/qa/questions/${id}/upvote`, "POST", {}));

  if (qa.locked) {
    return (
      <Card tone="pink" className="!p-4">
        <div className="flex items-center gap-3">
          <Lock size={20} aria-hidden className="shrink-0 text-pink" />
          <div className="min-w-0 flex-1">
            <p className="font-display text-[16px] font-bold leading-tight">{qa.title}</p>
            <p className="mt-0.5 text-[13px] text-dim">{num(qa.questionCount)} {qa.questionCount === 1 ? "întrebare" : "întrebări"}</p>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <TierTag>Doar membri</TierTag>
          <button onClick={goPass} className={`${btnPink} !min-h-11 !px-4 !text-[14px]`}>Devino membru</button>
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="font-display text-[16px] font-bold leading-tight">{qa.title}{!live && <span className="ml-2 text-[12px] font-semibold uppercase tracking-wide text-dim">Închis</span>}</p>
      {live && (
        <form onSubmit={ask} className="flex gap-2">
          <input className={`${field} min-w-0`} aria-label="Întrebarea ta" placeholder="Întrebarea ta" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
          <button className={`${btnPrimary} shrink-0 !px-4`} disabled={!text.trim() || busy} aria-label="Trimite întrebarea"><Send size={20} aria-hidden /></button>
        </form>
      )}
      {qa.questions.map((q) => (
        <article key={q.id} className="rounded-2xl border border-line bg-panel p-4">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="break-words text-[16px] leading-snug">{q.body}</p>
              <p className="mt-1 text-[12px] text-dim">{q.mine ? "Tu" : q.asker}</p>
            </div>
            {q.mine ? (
              <span className="flex min-h-11 min-w-11 shrink-0 flex-col items-center justify-center font-display text-[15px] font-bold tabular-nums text-dim">
                <ArrowBigUp size={22} aria-hidden />{q.votes}
              </span>
            ) : (
              <button
                onClick={() => up(q.id)}
                disabled={q.voted}
                aria-label={q.voted ? `Ai votat, ${q.votes}` : `Votează, ${q.votes}`}
                className={`flex min-h-11 min-w-11 shrink-0 flex-col items-center justify-center rounded-xl border px-2 font-display text-[15px] font-bold tabular-nums transition-colors duration-150 ${
                  q.voted ? "border-accent text-accent" : "border-line text-foreground hover:border-accent active:scale-95"
                }`}
              >
                <ArrowBigUp size={22} aria-hidden fill={q.voted ? "currentColor" : "none"} />{q.votes}
              </button>
            )}
          </div>
          {q.answer && (
            <div className="mt-3 rounded-xl border border-accent/50 bg-[#10150a] px-3.5 py-3">
              <p className="text-[12px] font-bold uppercase tracking-wide text-accent">{artistName}</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-snug">{q.answer}</p>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
