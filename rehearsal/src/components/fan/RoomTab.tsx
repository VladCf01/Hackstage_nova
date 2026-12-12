"use client";
import { useEffect, useRef, useState } from "react";
import { Headphones, Send } from "lucide-react";
import { api } from "@/lib/client";
import { Countdown } from "./Countdown";
import { clockText, useNow } from "./clock";
import { PartyView, partyElapsed } from "./PartyView";
import { btnGhost, btnPrimary, field, MembersOnly } from "./ui";
import { ArtistPost } from "./RoomPosts";
import { PollCard } from "./PollCard";
import { QaBanner, QaSection } from "./QaPanel";
import { errText, num } from "./ro";
import { ApiError } from "@/lib/client";
import { useToast } from "./Toast";
import type { MemberData } from "./FanApp";
import type { Act } from "./types";

const timeFmt = new Intl.DateTimeFormat("ro-RO", { hour: "2-digit", minute: "2-digit" });

type Section = "posts" | "qa" | "chat";
const SECTIONS: { id: Section; label: string }[] = [
  { id: "posts", label: "Postări" },
  { id: "qa", label: "Q&A" },
  { id: "chat", label: "Chat" },
];

export function RoomTab({ data, slug, act, goPass }: { data: MemberData; slug: string; act: Act; goPass: () => void }) {
  const { me, extras, artist, room, messages, poll, qa } = data;
  const [section, setSection] = useState<Section>("posts");
  const [partyOpen, setPartyOpen] = useState(false);
  const [older, setOlder] = useState(false);
  const [text, setText] = useState("");
  const toast = useToast();
  const party = artist.nextParty;
  const now = useNow(1000);
  const hasTier = me.activeTiers.some((t) => t.artist_slug === slug);

  const posts = messages.filter((m) => m.authorType === "artist").sort((a, b) => b.id - a.id);
  const chat = messages.filter((m) => m.authorType === "fan");
  const shownPosts = older ? posts : posts.slice(0, 3);

  const chatEnd = chat.length ? chat[chat.length - 1].id : 0;
  const chatBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = chatBox.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatEnd, section]);

  const joinParty = async () => {
    setPartyOpen(true); // open at once; the join and the reload finish behind it
    if (!extras.partyJoined) await act(() => api(`/api/artists/${slug}/party/join`, "POST", {}));
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText("");
    try {
      await api(`/api/artists/${slug}/messages`, "POST", { body });
    } catch (e) {
      if (e instanceof ApiError && e.code === "TIER_ONLY") toast("Chatul e pentru membri.", "error");
      else toast(errText(e), "error");
    }
    await act(async () => null);
  };

  const elapsed = party ? partyElapsed(party, now) : 0;
  const live = !!party && elapsed >= 0 && elapsed < party.song_length_s;
  const over = !!party && elapsed >= party.song_length_s;

  const partyFans = room.partyFans?.joined ?? 0;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="sr-only">Cameră</h1>

      {/* Live strip: one quiet line each for the party and the Q&A; a party that is over shows nothing. */}
      {party && !over && (
        <div className="flex items-center gap-3">
          <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${live ? "bg-accent text-black" : "bg-raise text-foreground"}`}>
            <Headphones size={18} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold">{party.song_title}</p>
            <p className="text-[13px] text-dim">
              {live ? (
                <span className="text-accent">Live · <span className="tabular-nums">{clockText(elapsed)}</span></span>
              ) : (
                <Countdown to={party.starts_at} className="tabular-nums" />
              )}
              {" · "}
              {num(partyFans)} {partyFans === 1 ? "fan" : "fani"}
            </p>
          </div>
          <button onClick={joinParty} className={`${live ? btnPrimary : btnGhost} !min-h-10 shrink-0 !px-4 !text-[14px]`}>
            {extras.partyJoined ? "Deschide" : "Intră"}
          </button>
        </div>
      )}

      <QaBanner qa={qa} member={hasTier} onOpen={() => setSection("qa")} />

      <div role="group" aria-label="Secțiuni" className="flex gap-1 border-b border-line">
        {SECTIONS.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setSection(id)}
            aria-pressed={section === id}
            className={`relative min-h-11 px-3 text-[15px] font-semibold transition-colors duration-150 ${section === id ? "text-foreground" : "text-dim hover:text-foreground"}`}
          >
            {label}
            {section === id && <span aria-hidden className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-accent" />}
          </button>
        ))}
      </div>

      {section === "posts" && (
        <section className="flex flex-col">
          {poll && <div className="pb-6"><PollCard poll={poll} act={act} goPass={goPass} /></div>}
          <div className="flex flex-col divide-y divide-line">
            {shownPosts.map((m) => <ArtistPost key={m.id} m={m} name={artist.artist.name} slug={slug} hasTier={hasTier} goPass={goPass} />)}
          </div>
          {posts.length > 3 && (
            <button onClick={() => setOlder(!older)} className="min-h-11 self-center text-[14px] font-semibold text-dim hover:text-foreground">
              {older ? "Mai puține" : `Încă ${posts.length - 3}`}
            </button>
          )}
        </section>
      )}

      {section === "qa" && <QaSection qa={qa} act={act} goPass={goPass} artistName={artist.artist.name} />}

      {section === "chat" &&
        (!hasTier ? (
          <MembersOnly goPass={goPass} />
        ) : (
          <div className="flex flex-col gap-3">
            <div ref={chatBox} className="flex max-h-[360px] min-h-32 flex-col gap-3 overflow-y-auto overscroll-contain">
              {chat.map((m) => {
                const mine = m.author === me.fan.name;
                return (
                  <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                    <p className="mb-1 px-1 text-[12px] text-dim">{mine ? "Tu" : m.author} · {timeFmt.format(new Date(m.createdAt))}</p>
                    <p className={`max-w-[80%] break-words rounded-3xl px-4 py-2.5 text-[15px] leading-snug ${mine ? "bg-accent text-black" : "bg-panel text-foreground"}`}>{m.body}</p>
                  </div>
                );
              })}
            </div>
            <form onSubmit={send} className="flex items-center gap-2">
              <input className={`${field} !rounded-full !border-transparent !bg-panel focus:!border-accent`} aria-label="Mesaj" placeholder="Scrie ceva" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
              <button className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-black transition-opacity duration-150 active:scale-95 disabled:opacity-40" disabled={!text.trim()} aria-label="Trimite"><Send size={19} aria-hidden /></button>
            </form>
          </div>
        ))}

      {partyOpen && party && (
        <PartyView party={party} joined={room.partyFans?.joined ?? 0} artistName={artist.artist.name} onClose={() => setPartyOpen(false)} />
      )}
    </div>
  );
}
