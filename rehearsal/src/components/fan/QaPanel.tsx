"use client";
import { useState } from "react";
import { ArrowBigUp, MessageCircleQuestion, Send } from "lucide-react";
import { api } from "@/lib/client";
import { clockText, useNow } from "./clock";
import { btnPrimary, field, MembersOnly } from "./ui";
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
    <div className="flex items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-black">
        <MessageCircleQuestion size={18} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold">{qa.title}</p>
        <p className="flex items-center gap-1.5 text-[13px] text-accent">
          <span className="size-1.5 rounded-full bg-accent fan-pulse" aria-hidden /> Live · <span className="tabular-nums">{clockText(left)}</span>
        </p>
      </div>
      <button onClick={onOpen} className={`${btnPrimary} !min-h-10 shrink-0 !px-4 !text-[14px]`}>{member ? "Întreabă" : "Vezi"}</button>
    </div>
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
      <MembersOnly
        goPass={goPass}
        label={
          <>
            {qa.title}
            <span className="block text-[13px] font-normal text-dim">{num(qa.questionCount)} {qa.questionCount === 1 ? "întrebare" : "întrebări"}</span>
          </>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* While live, the strip above already names it. */}
      {!live && <p className="text-[15px] font-semibold leading-tight">{qa.title}<span className="ml-2 text-[13px] font-normal text-dim">Închis</span></p>}
      {live && (
        <form onSubmit={ask} className="flex items-center gap-2">
          <input className={`${field} min-w-0 !rounded-full !border-transparent !bg-panel focus:!border-accent`} aria-label="Întrebarea ta" placeholder="Întrebarea ta" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-black transition-opacity duration-150 active:scale-95 disabled:opacity-40" disabled={!text.trim() || busy} aria-label="Trimite întrebarea"><Send size={19} aria-hidden /></button>
        </form>
      )}
      <div className="flex flex-col divide-y divide-line">
      {qa.questions.map((q) => (
        <article key={q.id} className="py-4 first:pt-0">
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
                className={`flex min-h-11 min-w-11 shrink-0 flex-col items-center justify-center rounded-2xl px-2 font-display text-[15px] font-bold tabular-nums transition-colors duration-150 ${
                  q.voted ? "text-accent" : "text-foreground hover:bg-panel active:scale-95"
                }`}
              >
                <ArrowBigUp size={22} aria-hidden fill={q.voted ? "currentColor" : "none"} />{q.votes}
              </button>
            )}
          </div>
          {q.answer && (
            <div className="mt-3 border-l-2 border-accent pl-3">
              <p className="text-[13px] font-semibold text-accent">{artistName}</p>
              <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-snug">{q.answer}</p>
            </div>
          )}
        </article>
      ))}
      </div>
    </div>
  );
}
