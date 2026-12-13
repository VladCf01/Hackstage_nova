"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { GlobalNav } from "@/components/global/GlobalNav";
import { useEffect, useState, type ReactNode } from "react";
import { api, fmt, usePoll, when } from "@/lib/client";
import { ClipPreview } from "./ClipPreview";

const ARTIST = "antonia";

// Pills, like the fan app: outline (neutral), tinted pink (an action), solid pink (the one decision: approve), red outline.
const pill = "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors disabled:pointer-events-none disabled:opacity-40";
const btn = `${pill} border border-line text-foreground/90 hover:border-accent/60 hover:text-accent`;
const btnAccent = `${pill} border border-accent/30 bg-accent/10 text-accent hover:bg-accent/20`;
const btnPrimary = `${pill} bg-accent px-3.5 font-bold text-black hover:brightness-110`;
const btnDanger = `${pill} border border-red-500/40 text-red-300 hover:bg-red-500/10`;
const input = "rounded-xl border border-line bg-black px-3 py-1.5 text-[12.5px] text-foreground outline-none transition-colors placeholder:text-dim/60 focus:border-accent";
const th = "px-3 pb-2 pt-1 text-left text-[11px] font-semibold uppercase tracking-[.08em] text-dim";
const td = "px-3 py-2.5 align-top";
const row = "border-t border-line/70 transition-colors hover:bg-white/[.025]";
const sub = "mb-2 text-[11px] font-semibold uppercase tracking-[.1em] text-dim";

function Mocked() {
  return <span className="ml-1 inline-flex items-center rounded-full border border-line px-2 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-[.08em] text-dim">mocked</span>;
}

function Section({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-panel">
      <h2 className="flex items-center gap-2 px-5 pb-3 pt-4 font-display text-[16px] font-bold tracking-tight text-foreground">
        {title.replace(/^\d+\.\s*/, "")} {note}
      </h2>
      <div className="px-5 pb-5 text-[13px]">{children}</div>
    </section>
  );
}

function Bar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-raise">
      <div className="fan-bar h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
    </div>
  );
}

async function loadAll() {
  const t0 = Date.now();
  // Every request gets a handler: when one fails (or the page is left mid-poll) Promise.all rejects once, and the
  // others would otherwise end as unhandled rejections in the console.
  const settled = <T,>(ps: Promise<T>[]) => { ps.forEach((p) => p.catch(() => {})); return Promise.all(ps); };
  const [queue, clips, drops, dash, pending, party, polls, qa, material] = await settled([
    api("/api/staff/queue"),
    api("/api/staff/clips"),
    api(`/api/staff/drops?artist=${ARTIST}`),
    api(`/api/staff/dashboard?artist=${ARTIST}`),
    api("/api/staff/pending"),
    api(`/api/staff/party?artist=${ARTIST}`),
    api(`/api/staff/polls?artist=${ARTIST}`),
    api(`/api/staff/qa?artist=${ARTIST}`),
    api(`/api/staff/kits?artist=${ARTIST}`),
  ]);
  return { queue, clips, drops, dash, pending, party, polls, qa, material, clockOffset: new Date(party.serverNow).getTime() - (t0 + Date.now()) / 2 };
}

export default function StaffPage() {
  const { data, error, reload } = usePoll(loadAll);
  const [msg, setMsg] = useState<string | null>(null);
  const [lastResults, setLastResults] = useState<Record<number, string>>({});
  const [ff, setFf] = useState<string | null>(null);
  const [alertsRes, setAlertsRes] = useState<Record<number, string>>({});
  const [artistText, setArtistText] = useState("");
  const [tierOnly, setTierOnly] = useState(false);
  const [kind, setKind] = useState("text");
  const [durationS, setDurationS] = useState("");
  const [postRes, setPostRes] = useState<string | null>(null);
  const [ffFan, setFfFan] = useState("all");
  const [partyRes, setPartyRes] = useState<string | null>(null);
  const [simRes, setSimRes] = useState<any>(null);
  const [previewId, setPreviewId] = useState<number | null>(null);

  /** Runs an action; shows an error in the top bar; always refreshes. */
  async function act<T>(fn: () => Promise<T>): Promise<T | undefined> {
    try {
      setMsg(null);
      return await fn();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      await reload();
    }
  }

  const queue = data?.queue;
  const clips = data?.clips?.clips ?? [];
  const stages: number[] = data?.clips?.stages ?? [];
  const drops = data?.drops?.drops ?? [];
  const d = data?.dash;
  const pendingFans: { id: number; name: string; pending: number }[] = data?.pending?.fans ?? [];
  const ffFanId = pendingFans.some((f) => String(f.id) === ffFan) ? Number(ffFan) : undefined; // gone from the list = all fans
  const ffWho = ffFanId === undefined ? "" : ` for ${pendingFans.find((f) => f.id === ffFanId)?.name}`;

  async function reset(keepFans: boolean) {
    const ok = confirm(
      keepFans
        ? "Wipes all data and reseeds. Real fans stay (same ids and rooms) and keep their joining. Sure?"
        : "This wipes ALL data, including real fans, and reseeds. Sure?",
    );
    if (!ok) return;
    const r = await act(() => api("/api/dev/reset", "POST", keepFans ? { keepFans: true } : {}));
    if (r) { setLastResults({}); setFf(null); setPostRes(null); setAlertsRes({}); setPartyRes(null); setFfFan("all"); }
  }

  return (
    <>
    <GlobalNav />
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-5 py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-dim">Global Records · {d?.artist?.name ?? ARTIST}</p>
          <h1 className="font-display text-[28px] font-extrabold leading-tight">Staff</h1>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-[12px] text-dim">
          {error ? <span className="text-red-400">{error}</span> : data ? <><span className="fan-pulse size-1.5 rounded-full bg-accent" aria-hidden />live, refreshes every 3 s</> : "loading"}
        </span>
      </header>
      {msg && <div className="rounded-2xl border border-red-500/60 px-4 py-2.5 text-[13px] text-red-300">{msg}</div>}

      <Reach clips={clips} totals={d?.rewardEconomy?.totals} />

      <Section title="1. Approval queue">
        <h3 className={sub}>Submitted clips ({queue?.clips.length ?? 0})</h3>
        {queue?.clips.length ? (
          <div className="overflow-x-auto [&_td]:px-2.5 [&_th]:px-2.5">
          <table className="w-full">
            <thead><tr><th className={th}>Fan</th><th className={th}>Kit</th><th className={th}>Caption</th><th className={th}>Lyric</th><th className={th}>Platform</th><th className={th}>Link</th><th className={th}>Cod</th><th className={th}>Submitted</th><th className={th}>Disclosed</th><th /></tr></thead>
            <tbody>
              {queue.clips.map((c: any) => (
                <tr key={c.id} className={row}>
                  <td className={td}><span className="whitespace-nowrap">{c.fan_name}</span><span className="block text-dim">{c.fan_city}</span></td>
                  <td className={td}><span className="block max-w-[120px] truncate" title={c.kit_title}>{c.kit_title}</span></td>
                  <td className={td}>{c.caption}</td>
                  <td className={td}>{c.lyric_line}</td>
                  <td className={td}>{c.platform}</td>
                  <td className={td}><a className="block max-w-[150px] truncate text-accent hover:underline" href={c.post_url} target="_blank" rel="noreferrer" title={c.post_url}>{c.post_url}</a></td>
                  <td className={`${td} whitespace-nowrap`}>
                    <b>{c.caption_code}</b>{" "}
                    <span className={c.code_status === "found" ? "text-accent" : c.code_status === "missing" ? "text-red-400" : "text-dim"}>
                      {c.code_status === "found" ? "găsit" : c.code_status === "missing" ? "lipsă" : "în așteptare"}{c.code_status === "found" && c.code_checked_mocked ? " (mocked)" : ""}
                    </span>
                    <div className="mt-1.5 flex gap-1.5">
                      <button className={btn} onClick={() => act(() => api(`/api/staff/clips/${c.id}/code`, "POST", { status: "found" }))}>Găsit</button>{" "}
                      <button className={btn} onClick={() => act(() => api(`/api/staff/clips/${c.id}/code`, "POST", { status: "missing" }))}>Lipsă</button>
                    </div>
                  </td>
                  <td className={td}>{when(c.submitted_at)}</td>
                  <td className={td}>{c.disclosed ? "yes" : "no"}</td>
                  <td className={`${td} whitespace-nowrap`}>
                    <button className={btn} onClick={() => setPreviewId(c.id)}>Preview</button>{" "}
                    <button className={btnPrimary} onClick={() => act(() => api(`/api/staff/clips/${c.id}/approve`, "POST", {}))}>Approve</button>{" "}
                    <button className={btnDanger} onClick={() => act(() => api(`/api/staff/clips/${c.id}/reject`, "POST", {}))}>Reject</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        ) : (
          <p className="text-dim">No clips waiting.</p>
        )}
        <h3 className={`${sub} mt-5`}>Pending kits ({queue?.kits.length ?? 0})</h3>
        {queue?.kits.length ? (
          <table className="w-full">
            <tbody>
              {queue.kits.map((k: any) => (
                <tr key={k.id} className={row}>
                  <td className={td}>{k.title}</td>
                  <td className={`${td} text-dim`}>{k.hook_label}</td>
                  <td className={td}><button className={btnPrimary} onClick={() => act(() => api(`/api/staff/kits/${k.id}/approve`, "POST", {}))}>Approve</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-dim">No kits waiting.</p>
        )}
      </Section>

      <Section title="Material">
        <MaterialAdmin kits={data?.material?.kits ?? []} act={act} />
      </Section>

      <Section title="2. Clips and views" note={<Mocked />}>
        {clips.length ? (
          <div className="max-h-[560px] overflow-auto rounded-2xl border border-line/70 [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-panel [&_th]:pt-3 [&_th]:px-2.5 [&_td]:px-2.5">
          <table className="w-full">
            <thead><tr><th className={th}>Fan</th><th className={th}>Kit</th><th className={th}>Caption</th><th className={`${th} text-right`}>Total views</th><th className={`${th} text-right`}>Pts pending</th><th className={`${th} text-right`}>Pts confirmed</th><th className={th}>Set new total views</th><th className={th}>Last action</th></tr></thead>
            <tbody>
              {clips.map((c: any) => (
                <ClipRow key={c.id} c={c} result={lastResults[c.id]} onSend={async (total: number) => {
                  const r: any = await act(() => api(`/api/staff/clips/${c.id}/views`, "POST", { totalViews: total }));
                  if (r) setLastResults((p) => ({ ...p, [c.id]: [r.newBase > 0 ? `+${fmt(r.newBase)} base points added` : "nothing added", r.bonus ? `bonus ${r.bonus.delta > 0 ? "+" : ""}${fmt(r.bonus.delta)}` : null].filter(Boolean).join(", ") }));
                  else setLastResults((p) => ({ ...p, [c.id]: "failed, see message at top" }));
                }} />
              ))}
            </tbody>
          </table>
          </div>
        ) : (
          <p className="text-dim">No approved clips yet.</p>
        )}
      </Section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Section title="3. Time" note={<Mocked />}>
          <div className="flex flex-wrap items-center gap-2">
            {stages.map((s) => (
              <button key={s} className={btnAccent} onClick={async () => {
                const r: any = await act(() => api("/api/staff/fast-forward", "POST", ffFanId === undefined ? { stage: s } : { stage: s, fanId: ffFanId }));
                if (r) setFf(`Day ${r.stage}${ffWho}: ${r.confirmed} record${r.confirmed === 1 ? "" : "s"} confirmed`);
              }}>Fast-forward to day {s}</button>
            ))}
            <select className={input} aria-label="Fan to fast-forward" value={ffFanId === undefined ? "all" : String(ffFanId)} onChange={(e) => setFfFan(e.target.value)}>
              <option value="all">All fans</option>
              {pendingFans.map((f) => (
                <option key={f.id} value={f.id}>{f.name}, {fmt(f.pending)} pending</option>
              ))}
            </select>
          </div>
          {ff && <p className="mt-2">{ff}</p>}
          <div className="mt-5 border-t border-line pt-4">
            <h3 className={sub}>Simulează vizualizări <span className="text-dim">(ziua {data?.clips?.simDay ?? 0})</span></h3>
            <div className="flex flex-wrap gap-2">
              {[1, 7, 28].map((n) => (
                <button key={n} className={btnAccent} onClick={async () => {
                  const r: any = await act(() => api("/api/staff/views/simulate", "POST", { days: n }));
                  if (r) setSimRes(r);
                }}>+{n} {n === 1 ? "zi" : "zile"}</button>
              ))}
            </div>
            {simRes && (
              <div className="mt-2">
                <p>Ziua {simRes.simDay}: {simRes.clips.length} clipuri citite, {fmt(simRes.clips.reduce((a: number, c: any) => a + c.newPoints, 0))} puncte noi</p>
                {simRes.confirmedStages.length > 0 && <p>Confirmate: {simRes.confirmedStages.map((c: any) => `ziua ${c.stage}: ${c.confirmed}`).join(", ")}</p>}
                <table className="mt-1"><tbody>
                  {simRes.clips.map((c: any) => (<tr key={c.clipId}><td className="pr-4 text-dim">#{c.clipId}</td><td className="pr-4 text-right">{fmt(c.views)}</td><td className="text-right">+{fmt(c.newPoints)}</td></tr>))}
                </tbody></table>
              </div>
            )}
          </div>
          <div className="mt-5 border-t border-line pt-4">
            <button className={btnAccent} onClick={async () => {
              const r: any = await act(() => api("/api/staff/party/start", "POST", { artistSlug: ARTIST, inSeconds: 30 }));
              if (r) setPartyRes(`Party #${r.party.id} created`);
            }}>Start listening party in 30 s</button>
            <PartyLine party={data?.party?.party} offset={data?.clockOffset ?? 0} />
            {partyRes && <p className="mt-1 text-dim">{partyRes}</p>}
          </div>
        </Section>

        <Section title="4. Post as the artist">
          <form className="flex flex-col gap-2" onSubmit={async (e) => {
            e.preventDefault();
            const timed = kind === "voice" || kind === "video";
            const r: any = await act(() => api("/api/staff/messages", "POST", { artistSlug: ARTIST, body: artistText, tierOnly, kind, ...(timed ? { durationS: Number(durationS) } : {}) }));
            if (r) { setPostRes(`Sent #${r.message.id} (${r.message.kind})${r.message.tier_only ? " (members only)" : ""}`); setArtistText(""); }
          }}>
            <div className="flex flex-wrap items-center gap-2">
              <select className={input} aria-label="Kind of post" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="text">text</option>
                <option value="voice">voice note</option>
                <option value="video">video</option>
                <option value="photo">photo</option>
              </select>
              {(kind === "voice" || kind === "video") && (
                <input className={`${input} w-28`} inputMode="numeric" aria-label="Length in seconds" placeholder="seconds" value={durationS} onChange={(e) => setDurationS(e.target.value.replace(/\D/g, ""))} />
              )}
            </div>
            <textarea className={`${input} h-16`} value={artistText} onChange={(e) => setArtistText(e.target.value)} placeholder={kind === "text" ? "Message to the room" : "Title or caption"} />
            <label className="flex items-center gap-2"><input type="checkbox" checked={tierOnly} onChange={(e) => setTierOnly(e.target.checked)} /> members only</label>
            <div><button className={btnAccent} disabled={!artistText.trim() || ((kind === "voice" || kind === "video") && !durationS)}>Send</button></div>
            {postRes && <p>{postRes}</p>}
          </form>
        </Section>

        <Section title="5. Drops">
          <table className="w-full">
            <tbody>
              {drops.map((dr: any) => (
                <tr key={dr.id} className="border-t border-line first:border-0">
                  <td className={td}>{dr.title}<br /><span className="text-dim">{dr.type}, live {when(dr.goes_live_at)}</span></td>
                  <td className={`${td} whitespace-nowrap text-right`}>{fmt(dr.requested)} asked<br /><span className="text-dim">{fmt(dr.alerts_sent)} alerted</span></td>
                  <td className={td}>
                    <button className={btn} onClick={async () => {
                      const r: any = await act(() => api(`/api/staff/drops/${dr.id}/send-alerts`, "POST", {}));
                      if (r) setAlertsRes((p) => ({ ...p, [dr.id]: `${r.sent} new of ${r.requested}` }));
                    }}>Send alerts</button>
                    {alertsRes[dr.id] && <div className="mt-1 text-dim">{alertsRes[dr.id]}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Section title="6. Live poll">
          <PollAdmin polls={data?.polls?.polls ?? []} act={act} />
        </Section>
        <Section title="7. Q&A">
          <QaAdmin qa={data?.qa} act={act} />
        </Section>
      </div>

      <Section title="8. Numbers">
        {!d ? <p className="text-dim">Loading.</p> : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-4">
              {d.pools.map((p: any) => (
                <div key={p.id}>
                  <h3 className={sub}>Pool: {p.name} {p.sponsor_name && <>({p.sponsor_name}) <Mocked /></>}</h3>
                  <Bar value={p.issued_points} max={p.budget_points} />
                  <p className="mt-1">{fmt(p.issued_points)} issued of {fmt(p.budget_points)}, {fmt(p.left_points)} left, <b className={p.status === "open" ? "text-accent" : "text-red-400"}>{p.status}</b></p>
                </div>
              ))}
              <div>
                <h3 className={sub}>Points</h3>
                <p>{fmt(d.points.confirmed)} confirmed, {fmt(d.points.pending)} pending</p>
              </div>
              <div>
                <h3 className={sub}>Tiers</h3>
                <p>{d.tiers.paid} paid, {d.tiers.reward} from rewards. Tier money: {fmt(d.tiers.mockedMoneyLei)} lei over {d.tiers.mockedPayments} payment{d.tiers.mockedPayments === 1 ? "" : "s"} <Mocked /></p>
              </div>
              <div>
                <h3 className={sub}>Top fans</h3>
                <table className="w-full"><tbody>{d.topFans.map((f: any) => (<tr key={f.fanId} className={row}><td className={`${td} text-dim`}>{f.rank}</td><td className={td}>{f.name} <span className="text-dim">{f.city}</span></td><td className={`${td} text-right`}>{fmt(f.points)}</td></tr>))}</tbody></table>
              </div>
            </div>
            <div className="flex flex-col gap-4">
              <div>
                <h3 className={sub}>Clips and views per kit <Mocked /></h3>
                <table className="w-full">
                  <thead><tr><th className={th}>Kit</th><th className={`${th} text-right`}>Clips</th><th className={`${th} text-right`}>Views</th></tr></thead>
                  <tbody>
                    {d.kits.map((k: any) => (
                      <KitRows key={k.kit_id} k={k} />
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                <h3 className={sub}>Fans by city</h3>
                <div className="flex max-w-md flex-col gap-1.5">{d.fansByCity.map((c: any) => (
                  <div key={c.city} className="grid grid-cols-[110px_1fr_28px] items-center gap-3">
                    <span className="truncate">{c.city}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-raise"><span className="block h-full rounded-full bg-accent" style={{ width: `${(c.fans / Math.max(1, ...d.fansByCity.map((x: any) => x.fans))) * 100}%` }} /></span>
                    <span className="text-right tabular-nums">{c.fans}</span>
                  </div>
                ))}</div>
              </div>
            </div>
          </div>
        )}
        {d && (
          <div className="mt-6 border-t border-line pt-5">
            <RewardEconomy eco={d.rewardEconomy} drops={drops} act={act} />
          </div>
        )}
      </Section>

      {(() => {
        // The clip is looked up on every poll: approved/rejected elsewhere, it leaves the queue and the preview closes.
        const pc = previewId === null ? undefined : queue?.clips.find((c: any) => c.id === previewId);
        if (!pc) return null;
        const kit = (data?.material?.kits ?? []).find((k: any) => k.id === pc.kit_id);
        return (
          <ClipPreview
            clip={pc}
            kit={kit}
            error={msg}
            onClose={() => setPreviewId(null)}
            onApprove={() => act(() => api(`/api/staff/clips/${pc.id}/approve`, "POST", {}))}
            onReject={() => act(() => api(`/api/staff/clips/${pc.id}/reject`, "POST", {}))}
          />
        );
      })()}

      <Section title="9. Reset demo">
        <div className="flex flex-wrap gap-2">
          <button className={btn} onClick={() => reset(true)}>Reset demo, keep fans</button>
          <button className={btnDanger} onClick={() => reset(false)}>Reset everything</button>
        </div>
      </Section>
    </main>
    </>
  );
}

/**
 * The label's headline: what the fans' clips brought and what it costs. Views come from the approved clips
 * (latest reading each); the cost per 1,000 views is the dashboard's estimate (shelf value of points issued x the
 * redeemed rewards' real-cost ratio), so it shows only once something has been redeemed.
 */
function Reach({ clips, totals }: { clips: any[]; totals: any }) {
  const views = clips.reduce((a, c) => a + (c.latest_views ?? 0), 0);
  // The clips list carries the fan's name and city, not their id: name + city tells the fans apart.
  const fans = new Set(clips.map((c) => `${c.fan_name}|${c.fan_city}`)).size;
  const top = clips.reduce<any>((best, c) => ((c.latest_views ?? 0) > (best?.latest_views ?? -1) ? c : best), null);
  const lo = totals?.costPer1000ViewsLow;
  const hi = totals?.costPer1000ViewsHigh;
  const cost = lo == null || hi == null ? "—" : lo.toFixed(1) === hi.toFixed(1) ? `${lo.toFixed(1)} lei` : `${lo.toFixed(1)}–${hi.toFixed(1)} lei`;
  const stat = "flex min-w-0 flex-col gap-1.5 border-line px-5 py-4 [&:not(:first-child)]:border-l [&_b]:font-display [&_b]:text-[28px] [&_b]:font-extrabold [&_b]:tracking-tight [&>span:first-child]:text-[12px]";
  return (
    <section aria-label="Reach" className="rounded-3xl border border-line bg-panel">
      <h2 className="flex items-center gap-2 px-5 pt-4 font-display text-[16px] font-bold tracking-tight">
        Reach <Mocked />
      </h2>
      <div className="grid grid-cols-2 pb-1 md:grid-cols-5">
        <div className={stat}>
          <span className="text-xs text-dim">Total views</span>
          <b className="text-2xl font-semibold text-accent">{fmt(views)}</b>
        </div>
        <div className={stat}>
          <span className="text-xs text-dim">Approved clips</span>
          <b className="text-2xl font-semibold">{fmt(clips.length)}</b>
        </div>
        <div className={stat}>
          <span className="text-xs text-dim">Fans making clips</span>
          <b className="text-2xl font-semibold">{fmt(fans)}</b>
        </div>
        <div className={stat}>
          <span className="text-xs text-dim">Real cost per 1,000 views</span>
          <b className="text-2xl font-semibold">{cost}</b>
          {totals?.shelfPer1000Views != null && <span className="text-xs text-dim">shelf value {totals.shelfPer1000Views.toFixed(1)} lei</span>}
        </div>
        <div className={stat}>
          <span className="text-xs text-dim">Top clip</span>
          {top ? (
            <>
              <b className="text-2xl font-semibold">{fmt(top.latest_views)}</b>
              <span className="truncate text-xs text-dim">{top.fan_name} · {top.kit_title}</span>
            </>
          ) : (
            <b className="text-2xl font-semibold">—</b>
          )}
        </div>
      </div>
    </section>
  );
}

/** Re-marks a kit's moments with AI (Claude + the pipeline's rubric by kind). Replaces the existing moments. */
function AiMomentsButton({ kitId, act }: { kitId: number; act: <T>(fn: () => Promise<T>) => Promise<T | undefined> }) {
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      <button
        className={btn}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const r = await act(() => api<{ moments: number; costUsd: number; model: string; via: string }>(`/api/staff/kits/${kitId}/ai-moments`, "POST", {}));
          setBusy(false);
          if (r) setLast(`${r.moments} momente`);
        }}
      >
        {busy ? "Caut momentele…" : "Marchează momentele"}
      </button>
      {last && <span className="text-dim">{last}</span>}
    </span>
  );
}

function MaterialAdmin({ kits, act }: { kits: any[]; act: <T>(fn: () => Promise<T>) => Promise<T | undefined> }) {
  const [f, setF] = useState({ title: "", kind: "concert", videoUrl: "", durationS: "", orientation: "landscape", soundUrl: "", hashtag: "#AntoniaLevitate", posterUrl: "" });
  const [m, setM] = useState({ kitId: "", startS: "", endS: "", label: "", lyric: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const kitId = kits.some((k) => String(k.id) === m.kitId) ? m.kitId : String(kits[0]?.id ?? "");
  return (
    <div className="flex flex-col gap-4">
      {kits.map((k) => (
        <div key={k.id} className="border-t border-line pt-2 first:border-0 first:pt-0">
          <div className="flex flex-wrap items-center gap-2">
            <p>{k.title} <span className="text-dim">#{k.id}, {k.kind}, {k.orientation === "portrait" ? "vertical" : "orizontal"}, {k.duration_s ?? "?"} s, {k.hashtag}, {k.status}</span></p>
            {k.assets && <AiMomentsButton kitId={k.id} act={act} />}
          </div>
          <table className="mt-1"><tbody>
            {k.moments.map((mo: any) => (
              <tr key={mo.id}>
                <td className="pr-4 text-dim">{mo.start_s}–{mo.end_s} s</td>
                <td className="pr-4">{mo.kind && <span className="mr-1.5 rounded-full bg-tint px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[.06em] text-accent">{mo.kind}</span>}{mo.label}</td>
                <td className="pr-4 text-dim">{mo.score != null ? Number(mo.score).toFixed(2) : ""}</td>
                <td className="max-w-[360px] pr-4 text-dim" title={mo.why ?? ""}>{mo.why ?? mo.lyric}</td>
                <td><button className={btn} onClick={() => act(() => api(`/api/staff/moments/${mo.id}`, "DELETE", {}))}>Șterge</button></td>
              </tr>
            ))}
          </tbody></table>
        </div>
      ))}
      <form className="flex flex-wrap items-center gap-2 border-t border-line pt-4" onSubmit={async (e) => {
        e.preventDefault();
        const r = await act(() => api("/api/staff/kits", "POST", { artistSlug: ARTIST, ...f, durationS: f.durationS === "" ? null : Number(f.durationS) }));
        if (r) setF((p) => ({ ...p, title: "", videoUrl: "", durationS: "", posterUrl: "" }));
      }}>
        <input className={`${input} w-48`} aria-label="Titlu" placeholder="Titlu" value={f.title} onChange={set("title")} />
        <select className={input} aria-label="Tip" value={f.kind} onChange={set("kind")}>
          <option value="concert">concert</option><option value="studio">studio</option><option value="bts">backstage</option><option value="song">piesa</option>
        </select>
        <select className={input} aria-label="Orientare" value={f.orientation} onChange={set("orientation")}>
          <option value="landscape">orizontal</option><option value="portrait">vertical</option>
        </select>
        <input className={`${input} w-56`} aria-label="Video" placeholder="/material/fisier.mp4" value={f.videoUrl} onChange={set("videoUrl")} />
        <input className={`${input} w-20`} inputMode="numeric" aria-label="Durată (s)" placeholder="secunde" value={f.durationS} onChange={(e) => setF((p) => ({ ...p, durationS: e.target.value.replace(/\D/g, "") }))} />
        <input className={`${input} w-56`} aria-label="Sunet" placeholder="Link sunet" value={f.soundUrl} onChange={set("soundUrl")} />
        <input className={`${input} w-36`} aria-label="Hashtag" placeholder="#hashtag" value={f.hashtag} onChange={set("hashtag")} />
        <input className={`${input} w-56`} aria-label="Poster" placeholder="/material/poster.jpg" value={f.posterUrl} onChange={set("posterUrl")} />
        <button className={btnAccent} disabled={!f.title.trim() || !f.videoUrl.trim()}>Creează material</button>
      </form>
      <form className="flex flex-wrap items-center gap-2" onSubmit={async (e) => {
        e.preventDefault();
        const r = await act(() => api(`/api/staff/kits/${kitId}/moments`, "POST", { startS: Number(m.startS), endS: Number(m.endS), label: m.label, lyric: m.lyric }));
        if (r) setM((p) => ({ ...p, startS: "", endS: "", label: "", lyric: "" }));
      }}>
        <select className={input} aria-label="Material" value={kitId} onChange={(e) => setM((p) => ({ ...p, kitId: e.target.value }))}>
          {kits.map((k) => (<option key={k.id} value={k.id}>{k.title}</option>))}
        </select>
        <input className={`${input} w-16`} inputMode="decimal" aria-label="Start (s)" placeholder="start" value={m.startS} onChange={(e) => setM((p) => ({ ...p, startS: e.target.value.replace(/[^\d.]/g, "") }))} />
        <input className={`${input} w-16`} inputMode="decimal" aria-label="Final (s)" placeholder="final" value={m.endS} onChange={(e) => setM((p) => ({ ...p, endS: e.target.value.replace(/[^\d.]/g, "") }))} />
        <input className={`${input} w-48`} aria-label="Nume moment" placeholder="Nume moment" value={m.label} onChange={(e) => setM((p) => ({ ...p, label: e.target.value }))} />
        <input className={`${input} w-56`} aria-label="Versuri" placeholder="Versuri (opțional)" value={m.lyric} onChange={(e) => setM((p) => ({ ...p, lyric: e.target.value }))} />
        <button className={btnAccent} disabled={!kitId || !m.label.trim() || m.startS === "" || m.endS === ""}>Adaugă moment</button>
      </form>
    </div>
  );
}

function PollAdmin({ polls, act }: { polls: any[]; act: <T>(fn: () => Promise<T>) => Promise<T | undefined> }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", "", "", ""]);
  const [hours, setHours] = useState("24");
  const filled = options.map((o) => o.trim()).filter(Boolean);
  return (
    <div className="flex flex-col gap-4">
      <form className="flex flex-col gap-2" onSubmit={async (e) => {
        e.preventDefault();
        const r = await act(() => api("/api/staff/polls", "POST", { artistSlug: ARTIST, question, options: filled, closesInHours: Number(hours) }));
        if (r) { setQuestion(""); setOptions(["", "", "", ""]); }
      }}>
        <input className={input} aria-label="Poll question" placeholder="Question" value={question} onChange={(e) => setQuestion(e.target.value)} />
        {options.map((o, i) => (
          <input key={i} className={input} aria-label={`Option ${i + 1}`} placeholder={`Option ${i + 1}${i < 2 ? "" : " (optional)"}`} value={o} onChange={(e) => setOptions(options.map((x, k) => (k === i ? e.target.value : x)))} />
        ))}
        <label className="flex items-center gap-2">Closes in <input className={`${input} w-16`} inputMode="decimal" aria-label="Hours until it closes" value={hours} onChange={(e) => setHours(e.target.value.replace(/[^\d.]/g, ""))} /> hours</label>
        <div><button className={btnAccent} disabled={!question.trim() || filled.length < 2 || !(Number(hours) > 0)}>Create poll</button></div>
      </form>
      {polls.map((p) => (
        <div key={p.id} className="border-t border-line pt-3">
          <p>{p.question} <span className="text-dim">#{p.id}, {p.closed ? "closed" : `open until ${when(p.closesAt)}`}</span></p>
          <table className="mt-1"><tbody>
            {p.options.map((o: string, i: number) => (<tr key={i}><td className="pr-4">{o}</td><td className="text-right">{p.counts[i]}</td></tr>))}
          </tbody></table>
          <p className="mt-1 text-dim">{p.total} vote{p.total === 1 ? "" : "s"}</p>
          {!p.closed && <button className={`${btn} mt-2`} onClick={() => act(() => api(`/api/staff/polls/${p.id}/close`, "POST", {}))}>Close poll</button>}
        </div>
      ))}
    </div>
  );
}

function QaAdmin({ qa, act }: { qa: any; act: <T>(fn: () => Promise<T>) => Promise<T | undefined> }) {
  const [title, setTitle] = useState("Q&A cu Antonia");
  const [minutes, setMinutes] = useState("30");
  const session = qa?.session;
  const questions: any[] = qa?.questions ?? [];
  return (
    <div className="flex flex-col gap-4">
      {!session ? (
        <form className="flex flex-wrap items-center gap-2" onSubmit={async (e) => {
          e.preventDefault();
          await act(() => api("/api/staff/qa", "POST", { artistSlug: ARTIST, title, minutes: Number(minutes) }));
        }}>
          <input className={`${input} min-w-0 flex-1`} aria-label="Session title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input className={`${input} w-16`} inputMode="numeric" aria-label="Length in minutes" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))} />
          <span>min</span>
          <button className={btnAccent} disabled={!title.trim() || !(Number(minutes) > 0)}>Start Q&amp;A</button>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p><b className="text-accent">Live</b> {session.title} <span className="text-dim">until {when(session.endsAt)}</span></p>
          <button className={btn} onClick={() => act(() => api(`/api/staff/qa/${session.id}/end`, "POST", {}))}>End session</button>
        </div>
      )}
      {session && questions.length === 0 && <p className="text-dim">No questions yet.</p>}
      {questions.map((q) => (
        <AnswerRow key={q.id} q={q} act={act} />
      ))}
    </div>
  );
}

function AnswerRow({ q, act }: { q: any; act: <T>(fn: () => Promise<T>) => Promise<T | undefined> }) {
  const [text, setText] = useState("");
  return (
    <div className="border-t border-line pt-3">
      <p>{q.body} <span className="text-dim">{q.asker}, {q.votes} vote{q.votes === 1 ? "" : "s"}</span></p>
      {q.answer && <p className="mt-1 text-accent">Answered: {q.answer}</p>}
      <form className="mt-2 flex gap-2" onSubmit={async (e) => {
        e.preventDefault();
        const r = await act(() => api(`/api/staff/qa/questions/${q.id}/answer`, "POST", { answer: text }));
        if (r) setText("");
      }}>
        <input className={`${input} min-w-0 flex-1`} aria-label={`Answer to: ${q.body}`} placeholder="Answer" value={text} onChange={(e) => setText(e.target.value)} />
        <button className={btnAccent} disabled={!text.trim()}>Answer</button>
      </form>
    </div>
  );
}

function KitRows({ k }: { k: any }) {
  return (
    <>
      <tr className={row}><td className={td}>{k.title} <span className="text-dim">({k.status})</span></td><td className={`${td} text-right`}>{k.clips}</td><td className={`${td} text-right`}>{fmt(k.views)}</td></tr>
      {k.captions.map((c: any) => (
        <tr key={c.caption} className="text-dim"><td className={`${td} pl-5`}>{c.caption}</td><td className={`${td} text-right`}>{c.clips}</td><td className={`${td} text-right`}>{fmt(c.views)}</td></tr>
      ))}
    </>
  );
}

function ClipRow({ c, result, onSend }: { c: any; result?: string; onSend: (total: number) => Promise<void> }) {
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(total: number) {
    setBusy(true);
    await onSend(total);
    setBusy(false);
  }
  return (
    <tr className={row}>
      <td className={td}><span className="whitespace-nowrap">{c.fan_name}</span><span className="block text-dim">{c.fan_city}</span></td>
      <td className={td}><span className="block max-w-[170px] truncate" title={c.kit_title}>{c.kit_title}</span></td>
      <td className={td}>{c.caption}</td>
      <td className={`${td} text-right`}>{fmt(c.latest_views)}</td>
      <td className={`${td} text-right`}>{fmt(c.points_pending)}</td>
      <td className={`${td} text-right`}>{fmt(c.points_confirmed)}</td>
      <td className={`${td} whitespace-nowrap`}>
        <input className={`${input} w-24`} inputMode="numeric" value={val} onChange={(e) => setVal(e.target.value.replace(/\D/g, ""))} placeholder="total views" />{" "}
        <button className={btn} disabled={busy || val === ""} onClick={() => send(Number(val))}>Set</button>{" "}
        {[1000, 10000, 100000].map((n) => (
          <button key={n} className={btn} disabled={busy} onClick={() => send(c.latest_views + n)}>+{fmt(n)}</button>
        ))}{" "}
        <select
          className={input}
          aria-label="Simulator outcome"
          title="How far the view simulator takes this clip"
          value={c.sim_potential == null ? "" : String(c.sim_potential)}
          onChange={(e) => api(`/api/staff/clips/${c.id}/potential`, "POST", { views: e.target.value === "" ? null : Number(e.target.value) }).catch(() => {})}
        >
          <option value="">țintă: auto</option>
          <option value="600">flop · 600</option>
          <option value="15000">normal · 15k</option>
          <option value="150000">viral · 150k</option>
          {c.sim_potential != null && ![600, 15000, 150000].includes(c.sim_potential) && <option value={String(c.sim_potential)}>{fmt(c.sim_potential)}</option>}
        </select>
      </td>
      <td className={td}>{result ?? ""}</td>
    </tr>
  );
}

/** starts in mm:ss / live / ended, on the server clock (offset = server minus this device), ticking every second. */
function PartyLine({ party, offset }: { party?: any; offset: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!party) return <p className="mt-2 text-dim">No party running or coming up.</p>;
  const elapsed = (now + offset - new Date(party.starts_at).getTime()) / 1000;
  const len: number = party.song_length_s;
  const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
  const state = elapsed < 0 ? `starts in ${mmss(-elapsed)}` : elapsed < len ? `live, ${mmss(elapsed)} of ${mmss(len)}` : "ended";
  return <p className="mt-2">Party #{party.id} ({party.song_title}): <b className={elapsed >= 0 && elapsed < len ? "text-accent" : ""}>{state}</b></p>;
}

/** The shared api() helper has no PATCH; same contract: JSON in, {error:{message}} out. */
async function patchReward(id: number, body: Record<string, unknown>) {
  const res = await fetch(`/api/staff/rewards/${id}`, { method: "PATCH", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.error) throw new Error(json?.error?.message ?? res.statusText);
  return json;
}

const dash = "—";
const lei = (n: number | null | undefined) => (n === null || n === undefined ? dash : fmt(Math.round(n)));
const dec = (n: number | null | undefined, digits = 1) => (n === null || n === undefined ? dash : n.toFixed(digits));
const pct = (n: number | null | undefined) => (n === null || n === undefined ? dash : `${Math.round(n * 100)}%`);

/** Reward cost table: what each reward is worth on the shelf against what it costs the label (estimates). */
function RewardEconomy({ eco, drops, act }: { eco: any; drops: any[]; act: <T>(fn: () => Promise<T>) => Promise<T | undefined> }) {
  const tourDrops = drops.filter((dr) => dr.type === "tour");
  const [stockText, setStockText] = useState<Record<number, string>>({});
  const [dropId, setDropId] = useState("");
  const [venue, setVenue] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [faceLei, setFaceLei] = useState("");
  const [count, setCount] = useState("");
  if (!eco) return null;
  const t = eco.totals;
  const chosenDrop = tourDrops.some((dr) => String(dr.id) === dropId) ? dropId : String(tourDrops[0]?.id ?? "");
  const range = (a: number, b: number) => (a === b ? lei(a) : `${lei(a)}–${lei(b)}`);
  const canAdd = !!chosenDrop && venue.trim() && eventDate && Number(faceLei) > 0 && Number(count) > 0;
  return (
    <div>
      <h3 className={sub}>Rewards</h3>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th className={th}>Reward</th><th className={th}>Shelf</th><th className={`${th} text-right`}>Points</th>
              <th className={`${th} text-right`}>Face lei</th><th className={`${th} text-right`}>Unit cost</th>
              <th className={`${th} text-right`}>Stock left</th><th className={`${th} text-right`}>Redeemed</th>
              <th className={`${th} text-right`}>Cost so far</th><th className={th}>Set stock</th>
            </tr>
          </thead>
          <tbody>
            {eco.rows.map((r: any) => (
              <tr key={r.id} className="border-t border-line" title={r.cost_note ?? undefined}>
                <td className={`${td} min-w-[220px]`}>{r.title}</td>
                <td className={`${td} text-dim`}>{r.shelf}</td>
                <td className={`${td} text-right`}>{fmt(r.cost_points)}</td>
                <td className={`${td} text-right`}>{fmt(r.face_lei)}</td>
                <td className={`${td} text-right whitespace-nowrap`}>{range(r.cost_low_lei, r.cost_high_lei)}</td>
                <td className={`${td} text-right whitespace-nowrap`}>{r.stock_left ?? "unlimited"} / {r.stock_total ?? "unlimited"}</td>
                <td className={`${td} text-right`}>{r.redeemed}</td>
                <td className={`${td} text-right whitespace-nowrap`}>{range(r.cost_low_total, r.cost_high_total)}</td>
                <td className={`${td} whitespace-nowrap`}>
                  <input
                    className={`${input} w-14`} inputMode="numeric" aria-label={`Stock left for ${r.title}`}
                    placeholder="n or -" value={stockText[r.id] ?? ""}
                    onChange={(e) => setStockText((p) => ({ ...p, [r.id]: e.target.value }))}
                  />{" "}
                  <button
                    className={btn}
                    disabled={!/^(\d+|-)$/.test((stockText[r.id] ?? "").trim())}
                    onClick={async () => {
                      const v = (stockText[r.id] ?? "").trim();
                      await act(() => patchReward(r.id, { stockLeft: v === "-" ? null : Number(v) }));
                      setStockText((p) => ({ ...p, [r.id]: "" }));
                    }}
                  >Set</button>
                </td>
              </tr>
            ))}
            <tr className="border-t border-line font-semibold">
              <td className={td}>Total</td><td className={td} /><td className={`${td} text-right`}>{fmt(t.pointsBurned)}</td>
              <td className={`${td} text-right`}>{fmt(t.faceRedeemedLei)}</td><td className={td} /><td className={td} /><td className={td} />
              <td className={`${td} text-right whitespace-nowrap`}>{range(t.costLowLei, t.costHighLei)}</td><td className={td} />
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-dim">
        Points issued {fmt(t.pointsIssued)}, burned {fmt(t.pointsBurned)}, outstanding {fmt(t.pointsOutstanding)}.
        Cost ratio {pct(t.ratioLow)}–{pct(t.ratioHigh)}.
        Shelf value per 1,000 views {dec(t.shelfPer1000Views)} lei.
        Real cost per 1,000 views {dec(t.costPer1000ViewsLow)}–{dec(t.costPer1000ViewsHigh)} lei.
      </p>
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await act(() => api("/api/staff/rewards", "POST", {
            dropId: Number(chosenDrop), venue: venue.trim(), eventDate, faceLei: Number(faceLei), stock: Number(count),
          }));
          if (r) { setVenue(""); setEventDate(""); setFaceLei(""); setCount(""); }
        }}
      >
        <span className="text-dim">Add concert tickets</span>
        <select className={input} value={chosenDrop} onChange={(e) => setDropId(e.target.value)} aria-label="Tour drop">
          {tourDrops.map((dr) => <option key={dr.id} value={dr.id}>{dr.title}</option>)}
        </select>
        <input className={`${input} w-28`} placeholder="Venue" value={venue} onChange={(e) => setVenue(e.target.value)} />
        <input className={input} type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} aria-label="Date" />
        <input className={`${input} w-20`} inputMode="numeric" placeholder="Face lei" value={faceLei} onChange={(e) => setFaceLei(e.target.value)} />
        <input className={`${input} w-16`} inputMode="numeric" placeholder="Count" value={count} onChange={(e) => setCount(e.target.value)} />
        <button className={btnAccent} disabled={!canAdd}>Add</button>
      </form>
    </div>
  );
}
