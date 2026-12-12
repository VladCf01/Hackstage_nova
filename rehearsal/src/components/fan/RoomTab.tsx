"use client";
import { useEffect, useRef, useState } from "react";
import { Headphones, Lock, Send } from "lucide-react";
import { api } from "@/lib/client";
import { Countdown } from "./Countdown";
import { clockText, useNow } from "./clock";
import { PartyView, partyElapsed } from "./PartyView";
import { btnPink, btnPrimary, Card, field } from "./ui";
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

  return (
    <div className="flex flex-col gap-6">
      <h1 className="sr-only">Cameră</h1>

      {party && (
        <section className={`rounded-2xl border p-4 ${live ? "border-accent bg-[#10150a]" : "border-line bg-panel"}`}>
          <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.14em] text-dim">
            <Headphones size={16} aria-hidden className={live ? "text-accent" : ""} />
            {live ? <span className="text-accent">Live acum</span> : over ? "S-a încheiat" : "Listening party"}
          </div>
          <p className="mt-2 font-display text-[19px] font-bold leading-tight">{party.song_title}</p>
          <p className="mt-1 text-[14px] text-dim">
            {live ? (
              <>Suntem la <b className="tabular-nums text-foreground">{clockText(elapsed)}</b></>
            ) : over ? (
              "Mulțumim că ai ascultat cu noi."
            ) : (
              <>Începe în <Countdown to={party.starts_at} className="font-semibold text-foreground" /></>
            )}
            {" · "}
            {num(room.partyFans?.joined ?? 0)} {(room.partyFans?.joined ?? 0) === 1 ? "fan" : "fani"}
          </p>
          {!over && (
            <button onClick={joinParty} className={`${btnPrimary} mt-4 w-full`}>
              {extras.partyJoined ? "Deschide party-ul" : "Intră în party"}
            </button>
          )}
        </section>
      )}

      <QaBanner qa={qa} member={hasTier} onOpen={() => setSection("qa")} />

      <div role="group" aria-label="Secțiuni" className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-panel p-1">
        {SECTIONS.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setSection(id)}
            aria-pressed={section === id}
            className={`min-h-11 rounded-lg text-[14px] font-semibold transition-colors duration-150 ${section === id ? "bg-accent text-black" : "text-dim hover:text-foreground"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {section === "posts" && (
        <section className="flex flex-col gap-3">
          {poll && <PollCard poll={poll} act={act} goPass={goPass} />}
          {shownPosts.map((m) => <ArtistPost key={m.id} m={m} name={artist.artist.name} hasTier={hasTier} goPass={goPass} />)}
          {posts.length > 3 && (
            <button onClick={() => setOlder(!older)} className="min-h-11 self-start text-[13px] font-semibold text-accent">
              {older ? "Arată mai puține" : `Vezi încă ${posts.length - 3}`}
            </button>
          )}
        </section>
      )}

      {section === "qa" && <QaSection qa={qa} act={act} goPass={goPass} artistName={artist.artist.name} />}

      {section === "chat" && (
        <div>
        {!hasTier ? (
          <Card tone="pink" className="!p-4">
            <div className="flex items-center gap-3">
              <Lock size={20} aria-hidden className="shrink-0 text-pink" />
              <p className="min-w-0 flex-1 font-display text-[16px] font-bold leading-tight">Chatul e pentru membri</p>
              <button onClick={goPass} className={`${btnPink} !min-h-11 shrink-0 !px-4 !text-[14px]`}>Devino membru</button>
            </div>
          </Card>
        ) : (
        <Card className="!p-0">
          <div ref={chatBox} className="flex max-h-[340px] min-h-32 flex-col gap-3 overflow-y-auto overscroll-contain p-4">
            {chat.map((m) => {
              const mine = m.author === me.fan.name;
              return (
                <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                  <p className="mb-0.5 text-[12px] text-dim">{mine ? "Tu" : m.author} · {timeFmt.format(new Date(m.createdAt))}</p>
                  <p className={`max-w-[85%] break-words rounded-2xl px-3.5 py-2 text-[15px] leading-snug ${mine ? "bg-accent text-black" : "bg-raise text-foreground"}`}>{m.body}</p>
                </div>
              );
            })}
          </div>
          <form onSubmit={send} className="flex gap-2 border-t border-line p-3">
            <input className={field} aria-label="Mesaj" placeholder="Scrie ceva" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
            <button className={`${btnPrimary} shrink-0 !px-4`} disabled={!text.trim()} aria-label="Trimite"><Send size={20} aria-hidden /></button>
          </form>
        </Card>
        )}
        </div>
      )}

      {partyOpen && party && (
        <PartyView party={party} joined={room.partyFans?.joined ?? 0} artistName={artist.artist.name} onClose={() => setPartyOpen(false)} />
      )}
    </div>
  );
}
