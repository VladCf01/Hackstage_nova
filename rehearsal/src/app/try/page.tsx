"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, type ReactNode } from "react";
import { api, ApiError, fmt, usePoll, when } from "@/lib/client";

const ARTIST = "antonia";

const btn = "border border-line bg-panel px-2 py-1 text-xs hover:border-accent hover:text-accent disabled:opacity-40";
const btnAccent = "bg-accent px-3 py-2 text-xs font-semibold text-black hover:opacity-80 disabled:opacity-40";
const input = "w-full border border-line bg-black px-2 py-2 text-sm text-foreground outline-none focus:border-accent";

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border border-line bg-panel">
      <h2 className="border-b border-line px-3 py-2 text-xs font-semibold uppercase tracking-wider text-accent">{title}</h2>
      <div className="flex flex-col gap-2 p-3 text-sm">{children}</div>
    </section>
  );
}

async function safe<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof ApiError && e.code === "UNAUTHENTICATED") throw e;
    return null;
  }
}

async function loadAll() {
  let me: any;
  try {
    me = await api("/api/me");
  } catch (e) {
    if (e instanceof ApiError && e.code === "UNAUTHENTICATED") return { me: null };
    throw e;
  }
  const [artist, tier, kits, rewards, clips, redemptions, points, messages] = await Promise.all([
    api(`/api/artists/${ARTIST}`),
    api(`/api/artists/${ARTIST}/tier`),
    api(`/api/artists/${ARTIST}/kits`),
    api(`/api/artists/${ARTIST}/rewards`),
    api("/api/clips/mine"),
    api("/api/redemptions/mine"),
    api("/api/points/mine"),
    safe(api(`/api/artists/${ARTIST}/messages`)), // 403 until the fan has joined
  ]);
  return { me, artist, tier, kits: kits.kits, rewards, clips: clips.clips, redemptions: redemptions.redemptions, points: points.records, messages: messages?.messages ?? null };
}

export default function TryPage() {
  const { data, error, reload } = usePoll(loadAll);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function act<T>(label: string, fn: () => Promise<T>, describe?: (r: T) => string): Promise<T | undefined> {
    try {
      const r = await fn();
      setNote({ ok: true, text: `${label}: ${describe ? describe(r) : "done"}` });
      return r;
    } catch (e) {
      setNote({ ok: false, text: `${label}: ${(e as Error).message}` });
    } finally {
      await reload();
    }
  }

  if (!data) return <Shell error={error}><p className="text-dim text-sm">Loading.</p></Shell>;
  if (!data.me) return <Shell error={error}><Login onDone={reload} /></Shell>;

  const { me, artist, tier, kits, rewards, clips, redemptions, points, messages } = data as any;
  const mem = me.memberships.find((m: any) => m.artist.slug === ARTIST);
  const hasTier = me.activeTiers.some((t: any) => t.artist_slug === ARTIST);

  return (
    <Shell error={error}>
      {me.unreadAlerts.length > 0 && (
        <div className="border border-accent px-3 py-2 text-sm">
          {me.unreadAlerts.map((a: any) => (<div key={a.id}>{a.body} <span className="text-dim">{when(a.created_at)}</span></div>))}
        </div>
      )}
      {note && <div className={`border px-3 py-2 text-xs ${note.ok ? "border-line text-foreground" : "border-red-500 text-red-300"}`}>{note.text}</div>}

      <Box title="Me">
        <div className="flex items-baseline justify-between">
          <span>{me.fan.name} <span className="text-dim">{me.fan.city}</span></span>
          <span className="text-dim">{mem ? "in the room" : "not in the room"}</span>
        </div>
        <div className="flex gap-6">
          <div><div className="text-4xl font-semibold text-accent">{fmt(me.balance)}</div><div className="text-xs text-dim">confirmed</div></div>
          <div><div className="text-4xl font-semibold">{fmt(me.pending)}</div><div className="text-xs text-dim">pending</div></div>
        </div>
        {mem && (
          <div className="text-xs">
            Membership: <b className={hasTier ? "text-accent" : ""}>{hasTier ? "active" : "not active"}</b>
          </div>
        )}
        {mem && !hasTier && (
          <button className={btn} onClick={() => act("Pay for the membership", () => api(`/api/artists/${ARTIST}/tier/pay`, "POST", {}), () => `membership active for ${tier.months} month${tier.months === 1 ? "" : "s"}`)}>
            Pay for the membership, {tier.priceLei} lei (mocked)
          </button>
        )}
      </Box>

      <Box title={`${artist.artist.name}'s room`}>
        {!mem ? (
          <button className={btnAccent} onClick={() => act("Join room", () => api(`/api/artists/${ARTIST}/join`, "POST", {}), (r: any) => (r.joined ? "joined" : "already in the room"))}>Join {artist.artist.name}&apos;s room</button>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <button className={btn} onClick={() => act("Listening party", () => api(`/api/artists/${ARTIST}/party/join`, "POST", {}), () => "joined the party")}>Join listening party</button>
            </div>
            {artist.nextParty && <div className="text-xs text-dim">Party: {artist.nextParty.song_title}, {when(artist.nextParty.starts_at)}</div>}
            <TicketForm onClaim={(code) => act("Ticket", () => api("/api/tickets/claim", "POST", { code }), (r: any) => `${r.event}, stamp only, no points`)} />
            {artist.pool && <div className="text-xs text-dim">Pool {artist.pool.name}: {artist.pool.status}, {fmt(artist.pool.points_left)} points left</div>}
          </div>
        )}
      </Box>

      {mem && (
        <>
          <SubmitClip kits={kits} onSubmit={(b) => act("Submit clip", () => api("/api/clips", "POST", b), () => "submitted, waiting for staff")} />

          <Box title="My clips">
            {clips.length === 0 && <p className="text-xs text-dim">None yet.</p>}
            {clips.map((c: any) => (
              <div key={c.id} className="border-t border-line pt-2 text-xs">
                <div className="flex justify-between"><span>{c.kit_title}</span><b className={c.status === "approved" ? "text-accent" : c.status === "rejected" ? "text-red-400" : ""}>{c.status}</b></div>
                <div className="text-dim">{c.platform}, {when(c.submitted_at)}</div>
                <div>views {c.latest_views == null ? "-" : fmt(c.latest_views)} | points {fmt(c.points_pending)} pending, {fmt(c.points_confirmed)} confirmed</div>
              </div>
            ))}
          </Box>

          <Box title="Rewards">
            {rewards.rewards.map((r: any) => (
              <div key={r.id} className="flex items-center justify-between gap-2 border-t border-line pt-2 text-xs first:border-0 first:pt-0">
                <div>
                  <div>{r.title} {r.tier_only && <span className="border border-accent px-1 text-[10px] uppercase text-accent">member only</span>}</div>
                  <div className="text-dim">{fmt(r.cost_points)} points, {r.stock_left == null ? "unlimited" : `${r.stock_left} left`}</div>
                </div>
                <button className={btn} onClick={() => act(`Redeem ${r.title}`, () => api(`/api/rewards/${r.id}/redeem`, "POST", {}), (x: any) => `code ${x.redemption.code}, balance now ${fmt(x.balanceAfter)}${x.tier ? ", now a member" : ""}`)}>Redeem</button>
              </div>
            ))}
            <h3 className="mt-2 text-xs text-dim">My redemptions</h3>
            {redemptions.length === 0 && <p className="text-xs text-dim">None yet.</p>}
            {redemptions.map((d: any) => (
              <div key={d.id} className="flex justify-between text-xs"><span>{d.reward_title} <span className="text-dim">-{fmt(d.points_spent)}</span></span><b>{d.code}</b></div>
            ))}
          </Box>

          <Box title="Drops">
            {artist.drops.map((d: any) => (
              <div key={d.id} className="flex items-center justify-between gap-2 text-xs">
                <div>{d.title}<div className="text-dim">{d.type}, {when(d.goes_live_at)}</div></div>
                <button className={btn} onClick={() => act("Notify me", () => api(`/api/drops/${d.id}/notify`, "POST", {}), (r: any) => r.new ? "you will be notified" : "already on the list")}>Notify me</button>
              </div>
            ))}
          </Box>

          <Box title="Room chat">
            <div className="flex max-h-64 flex-col gap-1 overflow-y-auto text-xs">
              {(messages ?? []).map((m: any) => (
                <div key={m.id} className={m.authorType === "artist" ? "text-accent" : ""}>
                  <b>{m.author}</b> {m.locked ? <i className="text-dim">locked, members only</i> : m.body}
                  {m.tierOnly && !m.locked && <span className="text-dim"> (member only)</span>}
                </div>
              ))}
              {messages && messages.length === 0 && <span className="text-dim">No messages.</span>}
            </div>
            <Chat onSend={(body) => act("Chat", () => api(`/api/artists/${ARTIST}/messages`, "POST", { body }), () => "sent")} />
          </Box>
        </>
      )}

      <Box title="My points">
        {points.length === 0 && <p className="text-xs text-dim">No records.</p>}
        {points.map((r: any) => (
          <div key={r.id} className="flex justify-between gap-2 text-xs">
            <span>{r.reason}{r.release_stage ? ` (day ${r.release_stage})` : ""} <span className="text-dim">{when(r.created_at)}</span></span>
            <span className={r.status === "pending" ? "text-dim" : ""}>{r.delta > 0 ? "+" : ""}{fmt(r.delta)} <span className="text-dim">{r.status}</span></span>
          </div>
        ))}
      </Box>

      <button className={btn} onClick={async () => { await act("Log out", () => api("/api/auth/logout", "POST", {})); }}>Log out</button>
    </Shell>
  );
}

function Shell({ children, error }: { children: ReactNode; error: string | null }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-3 p-3">
      <header className="flex items-baseline justify-between">
        <h1 className="text-base font-semibold">Fan test console</h1>
        <span className="text-[10px] text-dim">{error ? <span className="text-red-400">{error}</span> : "polls every 3 s"}</span>
      </header>
      {children}
    </main>
  );
}

function Login({ onDone }: { onDone: () => Promise<void> }) {
  const [f, setF] = useState({ phone: "", name: "", city: "", age: "", code: "" });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Box title="Log in">
      <form className="flex flex-col gap-2" onSubmit={async (e) => {
        e.preventDefault();
        try { setErr(null); await api("/api/auth/login", "POST", f); await onDone(); } catch (x) { setErr((x as Error).message); }
      }}>
        <input className={input} placeholder="Phone" value={f.phone} onChange={set("phone")} />
        <input className={input} placeholder="Name" value={f.name} onChange={set("name")} />
        <input className={input} placeholder="City" value={f.city} onChange={set("city")} />
        <input className={input} placeholder="Age" inputMode="numeric" value={f.age} onChange={set("age")} />
        <input className={input} placeholder="Code (demo: 0000)" value={f.code} onChange={set("code")} />
        <button className={btnAccent}>Log in</button>
        {err && <p className="text-xs text-red-300">{err}</p>}
        <p className="text-[10px] text-dim">A new phone creates a new fan; a known phone logs in.</p>
      </form>
    </Box>
  );
}

function TicketForm({ onClaim }: { onClaim: (code: string) => Promise<unknown> }) {
  const [code, setCode] = useState("");
  return (
    <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); await onClaim(code); setCode(""); }}>
      <input className={input} placeholder="Event code (BP26)" value={code} onChange={(e) => setCode(e.target.value)} />
      <button className={btn} disabled={!code.trim()}>Claim</button>
    </form>
  );
}

function Chat({ onSend }: { onSend: (b: string) => Promise<unknown> }) {
  const [text, setText] = useState("");
  return (
    <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); await onSend(text); setText(""); }}>
      <input className={input} placeholder="Message" value={text} onChange={(e) => setText(e.target.value)} />
      <button className={btn} disabled={!text.trim()}>Send</button>
    </form>
  );
}

function SubmitClip({ kits, onSubmit }: { kits: any[]; onSubmit: (b: any) => Promise<unknown> }) {
  const [kitId, setKitId] = useState<number | null>(null);
  const [caption, setCaption] = useState("");
  const [lyric, setLyric] = useState("");
  const [platform, setPlatform] = useState("tiktok");
  const [url, setUrl] = useState("");
  const [disclosed, setDisclosed] = useState(false);
  const kit = kits.find((k) => k.id === kitId) ?? kits[0];
  if (!kit) return <Box title="Submit a clip"><p className="text-xs text-dim">No approved kits.</p></Box>;
  const caps: string[] = kit.caption_options ?? [];
  const lyrics: string[] = kit.lyric_options ?? [];
  const cap = caps.includes(caption) ? caption : caps[0] ?? "";
  const lyr = lyrics.includes(lyric) ? lyric : lyrics[0] ?? "";
  return (
    <Box title="Submit a clip">
      <form className="flex flex-col gap-2" onSubmit={async (e) => {
        e.preventDefault();
        await onSubmit({ kitId: kit.id, caption: cap, lyricLine: lyr, platform, postUrl: url, disclosed });
        setUrl("");
      }}>
        <select className={input} value={kit.id} onChange={(e) => setKitId(Number(e.target.value))}>
          {kits.map((k) => <option key={k.id} value={k.id}>{k.title}</option>)}
        </select>
        <select className={input} value={cap} onChange={(e) => setCaption(e.target.value)}>{caps.map((c) => <option key={c}>{c}</option>)}</select>
        <select className={input} value={lyr} onChange={(e) => setLyric(e.target.value)}>{lyrics.map((c) => <option key={c}>{c}</option>)}</select>
        <select className={input} value={platform} onChange={(e) => setPlatform(e.target.value)}>
          <option value="tiktok">TikTok</option><option value="instagram">Instagram</option>
        </select>
        <input className={input} placeholder="Post link" value={url} onChange={(e) => setUrl(e.target.value)} />
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={disclosed} onChange={(e) => setDisclosed(e.target.checked)} /> I disclosed this is rewarded</label>
        <button className={btnAccent} disabled={!url.trim() || !disclosed}>Submit clip</button>
      </form>
    </Box>
  );
}
