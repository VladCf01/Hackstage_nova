"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { GlobalNav } from "@/components/global/GlobalNav";
import { useEffect, useState, type ReactNode } from "react";
import { api, usePoll } from "@/lib/client";
import { ClipPreview } from "./ClipPreview";

const ARTIST = "antonia";

// Romanian formats, as in the fan app and the deck: 2.448.332 · 0,2 lei · 13 dec., 04:01
const fmt = (n: number | null | undefined) => (n ?? 0).toLocaleString("ro-RO");
const d1 = (n: number, digits = 1) => n.toLocaleString("ro-RO", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const when = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString("ro-RO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const KIND: Record<string, string> = { song: "piesă", concert: "concert", podcast: "podcast", studio: "studio", bts: "backstage" };
const STATUS: Record<string, string> = { approved: "aprobat", pending: "în așteptare", rejected: "respins", open: "deschis", closed: "închis" };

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
  return <span className="ml-1 inline-flex items-center rounded-full border border-line px-2 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-[.08em] text-dim">simulare</span>;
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
  const ffWho = ffFanId === undefined ? "" : ` pentru ${pendingFans.find((f) => f.id === ffFanId)?.name}`;

  async function reset(keepFans: boolean) {
    const ok = confirm(
      keepFans
        ? "Refaci datele de demo de la zero? Fanii reali rămân, în aceleași camere."
        : "Ștergi TOATE datele, inclusiv fanii reali, și refaci demo-ul de la zero?",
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
          <h1 className="font-display text-[28px] font-extrabold leading-tight">Aprobări și campanie</h1>
          <p className="max-w-2xl text-[14px] leading-snug text-dim">Aprobi clipurile fanilor, vezi ce aduce campania și ții legătura cu comunitatea artistului. Vizualizările sunt simulate până la conectarea platformelor.</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-[12px] text-dim">
          {error ? <span className="text-red-400">{error}</span> : data ? <><span className="fan-pulse size-1.5 rounded-full bg-accent" aria-hidden />live, se actualizează la 3 s</> : "se încarcă"}
        </span>
      </header>
      {msg && <div className="rounded-2xl border border-red-500/60 px-4 py-2.5 text-[13px] text-red-300">{msg}</div>}

      <Reach clips={clips} totals={d?.rewardEconomy?.totals} />

      <Section title="Coada de aprobare">
        <h3 className={sub}>Clipuri trimise ({queue?.clips.length ?? 0})</h3>
        {queue?.clips.length ? (
          <div className="overflow-x-auto [&_td]:px-2.5 [&_th]:px-2.5">
          <table className="w-full">
            <thead><tr><th className={th}>Fan</th><th className={th}>Material</th><th className={th}>Descriere</th><th className={th}>Vers</th><th className={th}>Platformă</th><th className={th}>Link</th><th className={th}>Cod</th><th className={th}>Trimis</th><th className={th}>Declarat</th><th /></tr></thead>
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
                      {c.code_status === "found" ? "găsit" : c.code_status === "missing" ? "lipsă" : "în așteptare"}{c.code_status === "found" && c.code_checked_mocked ? " (simulat)" : ""}
                    </span>
                    <div className="mt-1.5 flex gap-1.5">
                      <button className={btn} onClick={() => act(() => api(`/api/staff/clips/${c.id}/code`, "POST", { status: "found" }))}>Găsit</button>{" "}
                      <button className={btn} onClick={() => act(() => api(`/api/staff/clips/${c.id}/code`, "POST", { status: "missing" }))}>Lipsă</button>
                    </div>
                  </td>
                  <td className={td}>{when(c.submitted_at)}</td>
                  <td className={td}>{c.disclosed ? "da" : "nu"}</td>
                  <td className={`${td} whitespace-nowrap`}>
                    <button className={btn} onClick={() => setPreviewId(c.id)}>Vezi clipul</button>{" "}
                    <button className={btnPrimary} onClick={() => act(() => api(`/api/staff/clips/${c.id}/approve`, "POST", {}))}>Aprobă</button>{" "}
                    <button className={btnDanger} onClick={() => act(() => api(`/api/staff/clips/${c.id}/reject`, "POST", {}))}>Respinge</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        ) : (
          <p className="text-dim">Niciun clip de aprobat.</p>
        )}
        <h3 className={`${sub} mt-5`}>Materiale de aprobat ({queue?.kits.length ?? 0})</h3>
        {queue?.kits.length ? (
          <table className="w-full">
            <tbody>
              {queue.kits.map((k: any) => (
                <tr key={k.id} className={row}>
                  <td className={td}>{k.title}</td>
                  <td className={`${td} text-dim`}>{k.hook_label}</td>
                  <td className={td}><button className={btnPrimary} onClick={() => act(() => api(`/api/staff/kits/${k.id}/approve`, "POST", {}))}>Aprobă</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-dim">Niciun material de aprobat.</p>
        )}
      </Section>

      <Section title="Cifrele campaniei">
        {!d ? <p className="text-dim">Se încarcă.</p> : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-4">
              {d.pools.map((p: any) => (
                <div key={p.id}>
                  <h3 className={sub}>Buget: {p.name} {p.sponsor_name && <Mocked />}</h3>
                  <Bar value={p.issued_points} max={p.budget_points} />
                  <p className="mt-1">{fmt(p.issued_points)} puncte emise din {fmt(p.budget_points)}, {fmt(p.left_points)} rămase, <b className={p.status === "open" ? "text-accent" : "text-red-400"}>{STATUS[p.status] ?? p.status}</b></p>
                </div>
              ))}
              <div>
                <h3 className={sub}>Puncte</h3>
                <p>{fmt(d.points.confirmed)} confirmate, {fmt(d.points.pending)} în așteptare</p>
              </div>
              <div>
                <h3 className={sub}>Abonamente</h3>
                <p>{d.tiers.paid} plătite, {d.tiers.reward} din recompense. Încasări: {fmt(d.tiers.mockedMoneyLei)} lei din {d.tiers.mockedPayments} {d.tiers.mockedPayments === 1 ? "plată" : "plăți"} <Mocked /></p>
              </div>
              <div>
                <h3 className={sub}>Top fani</h3>
                <table className="w-full"><tbody>{d.topFans.map((f: any) => (<tr key={f.fanId} className={row}><td className={`${td} text-dim`}>{f.rank}</td><td className={td}>{f.name} <span className="text-dim">{f.city}</span></td><td className={`${td} text-right`}>{fmt(f.points)}</td></tr>))}</tbody></table>
              </div>
            </div>
            <div className="flex flex-col gap-4">
              <div>
                <h3 className={sub}>Clipuri și vizualizări pe material <Mocked /></h3>
                <table className="w-full">
                  <thead><tr><th className={th}>Material</th><th className={`${th} text-right`}>Clipuri</th><th className={`${th} text-right`}>Vizualizări</th></tr></thead>
                  <tbody>
                    {d.kits.map((k: any) => (
                      <KitRows key={k.kit_id} k={k} />
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                <h3 className={sub}>Fani pe orașe</h3>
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

      <Section title="Material">
        <MaterialAdmin kits={data?.material?.kits ?? []} act={act} />
      </Section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Section title="Postează ca artistul">
          <form className="flex flex-col gap-2" onSubmit={async (e) => {
            e.preventDefault();
            const timed = kind === "voice" || kind === "video";
            const r: any = await act(() => api("/api/staff/messages", "POST", { artistSlug: ARTIST, body: artistText, tierOnly, kind, ...(timed ? { durationS: Number(durationS) } : {}) }));
            if (r) { setPostRes(`Trimis #${r.message.id} (${r.message.kind})${r.message.tier_only ? " (doar membri)" : ""}`); setArtistText(""); }
          }}>
            <div className="flex flex-wrap items-center gap-2">
              <select className={input} aria-label="Kind of post" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="text">text</option>
                <option value="voice">mesaj vocal</option>
                <option value="video">video</option>
                <option value="photo">foto</option>
              </select>
              {(kind === "voice" || kind === "video") && (
                <input className={`${input} w-28`} inputMode="numeric" aria-label="Length in seconds" placeholder="secunde" value={durationS} onChange={(e) => setDurationS(e.target.value.replace(/\D/g, ""))} />
              )}
            </div>
            <textarea className={`${input} h-16`} value={artistText} onChange={(e) => setArtistText(e.target.value)} placeholder={kind === "text" ? "Mesaj pentru camera artistului" : "Titlu sau descriere"} />
            <label className="flex items-center gap-2"><input type="checkbox" checked={tierOnly} onChange={(e) => setTierOnly(e.target.checked)} /> doar pentru membri</label>
            <div><button className={btnAccent} disabled={!artistText.trim() || ((kind === "voice" || kind === "video") && !durationS)}>Trimite</button></div>
            {postRes && <p>{postRes}</p>}
          </form>
        </Section>

        <Section title="Drop-uri">
          <table className="w-full">
            <tbody>
              {drops.map((dr: any) => (
                <tr key={dr.id} className="border-t border-line first:border-0">
                  <td className={td}>{dr.title}<br /><span className="text-dim">{dr.type}, live {when(dr.goes_live_at)}</span></td>
                  <td className={`${td} whitespace-nowrap text-right`}>{fmt(dr.requested)} cereri<br /><span className="text-dim">{fmt(dr.alerts_sent)} notificați</span></td>
                  <td className={td}>
                    <button className={btn} onClick={async () => {
                      const r: any = await act(() => api(`/api/staff/drops/${dr.id}/send-alerts`, "POST", {}));
                      if (r) setAlertsRes((p) => ({ ...p, [dr.id]: `${r.sent} noi din ${r.requested}` }));
                    }}>Trimite alerte</button>
                    {alertsRes[dr.id] && <div className="mt-1 text-dim">{alertsRes[dr.id]}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Section title="Sondaj live">
          <PollAdmin polls={data?.polls?.polls ?? []} act={act} />
        </Section>
        <Section title="Q&A cu fanii">
          <QaAdmin qa={data?.qa} act={act} />
        </Section>
      </div>

      <div className="mt-6 flex flex-col gap-1 border-t border-line pt-6">
        <h2 className="font-display text-[20px] font-bold tracking-tight">Simulare pentru demo</h2>
        <p className="max-w-2xl text-[13px] text-dim">Țin locul platformelor până la integrare: vizualizările clipurilor, trecerea zilelor și resetarea datelor.</p>
      </div>

      <Section title="Clipuri și vizualizări" note={<Mocked />}>
        {clips.length ? (
          <div className="max-h-[560px] overflow-auto rounded-2xl border border-line/70 [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-panel [&_th]:pt-3 [&_th]:px-2.5 [&_td]:px-2.5">
          <table className="w-full">
            <thead><tr><th className={th}>Fan</th><th className={th}>Material</th><th className={th}>Descriere</th><th className={`${th} text-right`}>Vizualizări</th><th className={`${th} text-right`}>Puncte în așteptare</th><th className={`${th} text-right`}>Puncte confirmate</th><th className={th}>Setează vizualizările</th></tr></thead>
            <tbody>
              {clips.map((c: any) => (
                <ClipRow key={c.id} c={c} result={lastResults[c.id]} onSend={async (total: number) => {
                  const r: any = await act(() => api(`/api/staff/clips/${c.id}/views`, "POST", { totalViews: total }));
                  if (r) setLastResults((p) => ({ ...p, [c.id]: [r.newBase > 0 ? `+${fmt(r.newBase)} puncte de bază` : "nimic adăugat", r.bonus ? `bonus ${r.bonus.delta > 0 ? "+" : ""}${fmt(r.bonus.delta)}` : null].filter(Boolean).join(", ") }));
                  else setLastResults((p) => ({ ...p, [c.id]: "n-a mers, vezi mesajul de sus" }));
                }} />
              ))}
            </tbody>
          </table>
          </div>
        ) : (
          <p className="text-dim">Niciun clip aprobat încă.</p>
        )}
      </Section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Section title="Timp simulat" note={<Mocked />}>
          <div className="flex flex-wrap items-center gap-2">
            {stages.map((s) => (
              <button key={s} className={btnAccent} onClick={async () => {
                const r: any = await act(() => api("/api/staff/fast-forward", "POST", ffFanId === undefined ? { stage: s } : { stage: s, fanId: ffFanId }));
                if (r) setFf(`Ziua ${r.stage}${ffWho}: ${r.confirmed} ${r.confirmed === 1 ? "înregistrare confirmată" : "înregistrări confirmate"}`);
              }}>Sari la ziua {s}</button>
            ))}
            <select className={input} aria-label="Fan to fast-forward" value={ffFanId === undefined ? "all" : String(ffFanId)} onChange={(e) => setFfFan(e.target.value)}>
              <option value="all">Toți fanii</option>
              {pendingFans.map((f) => (
                <option key={f.id} value={f.id}>{f.name}, {fmt(f.pending)} în așteptare</option>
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
              if (r) setPartyRes(`Listening party #${r.party.id} creat`);
            }}>Pornește listening party în 30 s</button>
            <PartyLine party={data?.party?.party} offset={data?.clockOffset ?? 0} />
            {partyRes && <p className="mt-1 text-dim">{partyRes}</p>}
          </div>
        </Section>

        <Section title="Resetare demo">
          <div className="flex flex-wrap gap-2">
            <button className={btn} onClick={() => reset(true)}>Refă demo-ul, păstrează fanii</button>
            <button className={btnDanger} onClick={() => reset(false)}>Șterge tot</button>
          </div>
          <p className="mt-3 text-dim">Înainte de prezentare, „Refă demo-ul” readuce datele de start. Fanii care s-au înscris între timp rămân în camere.</p>
        </Section>
      </div>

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
  const cost = lo == null || hi == null ? "—" : d1(lo) === d1(hi) ? `${d1(lo)} lei` : `${d1(lo)}–${d1(hi)} lei`;
  const stat = "flex min-w-0 flex-col gap-1.5 border-line px-5 py-4 [&:not(:first-child)]:border-l [&_b]:font-display [&_b]:text-[28px] [&_b]:font-extrabold [&_b]:tracking-tight [&>span:first-child]:text-[12px]";
  return (
    <section aria-label="Reach" className="rounded-3xl border border-line bg-panel">
      <h2 className="flex items-center gap-2 px-5 pt-4 font-display text-[16px] font-bold tracking-tight">
        Reach-ul campaniei <Mocked />
      </h2>
      <div className="grid grid-cols-2 pb-1 md:grid-cols-5">
        <div className={stat}>
          <span className="text-xs text-dim">Vizualizări totale</span>
          <b className="text-2xl font-semibold text-accent">{fmt(views)}</b>
        </div>
        <div className={stat}>
          <span className="text-xs text-dim">Clipuri aprobate</span>
          <b className="text-2xl font-semibold">{fmt(clips.length)}</b>
        </div>
        <div className={stat}>
          <span className="text-xs text-dim">Fani care fac clipuri</span>
          <b className="text-2xl font-semibold">{fmt(fans)}</b>
        </div>
        <div className={stat}>
          <span className="text-xs text-dim">Cost real la 1.000 de vizualizări</span>
          <b className="text-2xl font-semibold">{cost}</b>
          {totals?.shelfPer1000Views != null && <span className="text-xs text-dim">valoare la raft {d1(totals.shelfPer1000Views)} lei</span>}
        </div>
        <div className={stat}>
          <span className="text-xs text-dim">Cel mai bun clip</span>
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
            <p>{k.title} <span className="text-dim">#{k.id} · {KIND[k.kind] ?? k.kind} · {k.orientation === "portrait" ? "vertical" : "orizontal"} · {k.duration_s ?? "?"} s · {k.hashtag} · {STATUS[k.status] ?? k.status}</span></p>
            {k.assets && <AiMomentsButton kitId={k.id} act={act} />}
          </div>
          <table className="mt-1"><tbody>
            {k.moments.map((mo: any) => (
              <tr key={mo.id}>
                <td className="pr-4 text-dim">{mo.start_s}–{mo.end_s} s</td>
                <td className="pr-4">{mo.kind && <span className="mr-1.5 rounded-full bg-tint px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[.06em] text-accent">{mo.kind}</span>}{mo.label}</td>
                <td className="pr-4 text-dim">{mo.score != null ? d1(Number(mo.score), 2) : ""}</td>
                <td className="max-w-[360px] pr-4 text-dim" title={mo.why ?? ""}>{mo.why ?? mo.lyric}</td>
                <td><button className={btn} onClick={() => act(() => api(`/api/staff/moments/${mo.id}`, "DELETE", {}))}>Șterge</button></td>
              </tr>
            ))}
          </tbody></table>
        </div>
      ))}
      <details className="border-t border-line pt-4">
        <summary className="cursor-pointer select-none text-[12px] font-semibold text-dim hover:text-foreground">Adaugă manual un material sau un moment</summary>
        <div className="mt-3 flex flex-col gap-3">
      <form className="flex flex-wrap items-center gap-2" onSubmit={async (e) => {
        e.preventDefault();
        const r = await act(() => api("/api/staff/kits", "POST", { artistSlug: ARTIST, ...f, durationS: f.durationS === "" ? null : Number(f.durationS) }));
        if (r) setF((p) => ({ ...p, title: "", videoUrl: "", durationS: "", posterUrl: "" }));
      }}>
        <input className={`${input} w-48`} aria-label="Titlu" placeholder="Titlu" value={f.title} onChange={set("title")} />
        <select className={input} aria-label="Tip" value={f.kind} onChange={set("kind")}>
          <option value="concert">concert</option><option value="studio">studio</option><option value="bts">backstage</option><option value="song">piesă</option>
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
      </details>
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
        <input className={input} aria-label="Poll question" placeholder="Întrebare" value={question} onChange={(e) => setQuestion(e.target.value)} />
        {options.map((o, i) => (
          <input key={i} className={input} aria-label={`Option ${i + 1}`} placeholder={`Varianta ${i + 1}${i < 2 ? "" : " (opțional)"}`} value={o} onChange={(e) => setOptions(options.map((x, k) => (k === i ? e.target.value : x)))} />
        ))}
        <label className="flex items-center gap-2">Se închide în <input className={`${input} w-16`} inputMode="decimal" aria-label="Hours until it closes" value={hours} onChange={(e) => setHours(e.target.value.replace(/[^\d.]/g, ""))} /> ore</label>
        <div><button className={btnAccent} disabled={!question.trim() || filled.length < 2 || !(Number(hours) > 0)}>Creează sondajul</button></div>
      </form>
      {polls.map((p) => (
        <div key={p.id} className="border-t border-line pt-3">
          <p>{p.question} <span className="text-dim">#{p.id}, {p.closed ? "închis" : `deschis până la ${when(p.closesAt)}`}</span></p>
          <table className="mt-1"><tbody>
            {p.options.map((o: string, i: number) => (<tr key={i}><td className="pr-4">{o}</td><td className="text-right">{p.counts[i]}</td></tr>))}
          </tbody></table>
          <p className="mt-1 text-dim">{p.total} {p.total === 1 ? "vot" : "voturi"}</p>
          {!p.closed && <button className={`${btn} mt-2`} onClick={() => act(() => api(`/api/staff/polls/${p.id}/close`, "POST", {}))}>Închide sondajul</button>}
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
          <button className={btnAccent} disabled={!title.trim() || !(Number(minutes) > 0)}>Pornește Q&amp;A</button>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p><b className="text-accent">Live</b> {session.title} <span className="text-dim">până la {when(session.endsAt)}</span></p>
          <button className={btn} onClick={() => act(() => api(`/api/staff/qa/${session.id}/end`, "POST", {}))}>Încheie sesiunea</button>
        </div>
      )}
      {session && questions.length === 0 && <p className="text-dim">Nicio întrebare încă.</p>}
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
      <p>{q.body} <span className="text-dim">{q.asker}, {q.votes} {q.votes === 1 ? "vot" : "voturi"}</span></p>
      {q.answer && <p className="mt-1 text-accent">Răspuns: {q.answer}</p>}
      <form className="mt-2 flex gap-2" onSubmit={async (e) => {
        e.preventDefault();
        const r = await act(() => api(`/api/staff/qa/questions/${q.id}/answer`, "POST", { answer: text }));
        if (r) setText("");
      }}>
        <input className={`${input} min-w-0 flex-1`} aria-label={`Answer to: ${q.body}`} placeholder="Răspunsul tău" value={text} onChange={(e) => setText(e.target.value)} />
        <button className={btnAccent} disabled={!text.trim()}>Răspunde</button>
      </form>
    </div>
  );
}

function KitRows({ k }: { k: any }) {
  return (
    <>
      <tr className={row}><td className={td}>{k.title} <span className="text-dim">({STATUS[k.status] ?? k.status})</span></td><td className={`${td} text-right`}>{k.clips}</td><td className={`${td} text-right`}>{fmt(k.views)}</td></tr>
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
      <td className={td}><span className="block max-w-[120px] truncate" title={c.kit_title}>{c.kit_title}</span></td>
      <td className={td}>{c.caption}</td>
      <td className={`${td} text-right`}>{fmt(c.latest_views)}</td>
      <td className={`${td} text-right`}>{fmt(c.points_pending)}</td>
      <td className={`${td} text-right`}>{fmt(c.points_confirmed)}</td>
      <td className={`${td} whitespace-nowrap`}>
        <input className={`${input} w-[88px]`} inputMode="numeric" value={val} onChange={(e) => setVal(e.target.value.replace(/\D/g, ""))} placeholder="vizualizări" />{" "}
        <button className={btn} disabled={busy || val === ""} onClick={() => send(Number(val))}>Setează</button>{" "}
        {[1000, 10000, 100000].map((n) => (
          <button key={n} className={btn} disabled={busy} onClick={() => send(c.latest_views + n)}>+{fmt(n)}</button>
        ))}{" "}
        <select
          className={input}
          aria-label="Simulator outcome"
          title="Până unde duce simulatorul acest clip"
          value={c.sim_potential == null ? "" : String(c.sim_potential)}
          onChange={(e) => api(`/api/staff/clips/${c.id}/potential`, "POST", { views: e.target.value === "" ? null : Number(e.target.value) }).catch(() => {})}
        >
          <option value="">țintă: auto</option>
          <option value="600">flop · 600</option>
          <option value="15000">normal · 15k</option>
          <option value="150000">viral · 150k</option>
          {c.sim_potential != null && ![600, 15000, 150000].includes(c.sim_potential) && <option value={String(c.sim_potential)}>{fmt(c.sim_potential)}</option>}
        </select>
        {result && <div className="mt-1.5 whitespace-normal text-[12px] text-dim">{result}</div>}
      </td>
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
  if (!party) return <p className="mt-2 text-dim">Niciun listening party în curs sau programat.</p>;
  const elapsed = (now + offset - new Date(party.starts_at).getTime()) / 1000;
  const len: number = party.song_length_s;
  const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
  const state = elapsed < 0 ? `începe în ${mmss(-elapsed)}` : elapsed < len ? `live, ${mmss(elapsed)} din ${mmss(len)}` : "încheiat";
  return <p className="mt-2">Listening party #{party.id} ({party.song_title}): <b className={elapsed >= 0 && elapsed < len ? "text-accent" : ""}>{state}</b></p>;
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
const dec = (n: number | null | undefined, digits = 1) => (n === null || n === undefined ? dash : d1(n, digits));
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
      <h3 className={sub}>Recompense</h3>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th className={th}>Recompensă</th><th className={th}>Raft</th><th className={`${th} text-right`}>Puncte</th>
              <th className={`${th} text-right`}>Valoare (lei)</th><th className={`${th} text-right`}>Cost unitar</th>
              <th className={`${th} text-right`}>Stoc rămas</th><th className={`${th} text-right`}>Revendicate</th>
              <th className={`${th} text-right`}>Cost până acum</th><th className={th}>Setează stocul</th>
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
                <td className={`${td} text-right whitespace-nowrap`}>{r.stock_total == null && r.stock_left == null ? "nelimitat" : `${r.stock_left ?? "nelimitat"} / ${r.stock_total ?? "nelimitat"}`}</td>
                <td className={`${td} text-right`}>{r.redeemed}</td>
                <td className={`${td} text-right whitespace-nowrap`}>{range(r.cost_low_total, r.cost_high_total)}</td>
                <td className={`${td} whitespace-nowrap`}>
                  <input
                    className={`${input} w-14`} inputMode="numeric" aria-label={`Stock left for ${r.title}`}
                    placeholder="nr. / -" value={stockText[r.id] ?? ""}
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
                  >Setează</button>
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
        Puncte emise {fmt(t.pointsIssued)}, cheltuite {fmt(t.pointsBurned)}, încă în conturi {fmt(t.pointsOutstanding)}.
        Raport cost {pct(t.ratioLow)}–{pct(t.ratioHigh)}.
        Valoare la raft la 1.000 de vizualizări: {dec(t.shelfPer1000Views)} lei.
        Cost real la 1.000 de vizualizări: {dec(t.costPer1000ViewsLow)}–{dec(t.costPer1000ViewsHigh)} lei.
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
        <span className="text-dim">Adaugă bilete la concert</span>
        <select className={input} value={chosenDrop} onChange={(e) => setDropId(e.target.value)} aria-label="Tour drop">
          {tourDrops.map((dr) => <option key={dr.id} value={dr.id}>{dr.title}</option>)}
        </select>
        <input className={`${input} w-28`} placeholder="Locație" value={venue} onChange={(e) => setVenue(e.target.value)} />
        <input className={input} type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} aria-label="Date" />
        <input className={`${input} w-20`} inputMode="numeric" placeholder="Preț (lei)" value={faceLei} onChange={(e) => setFaceLei(e.target.value)} />
        <input className={`${input} w-16`} inputMode="numeric" placeholder="Număr" value={count} onChange={(e) => setCount(e.target.value)} />
        <button className={btnAccent} disabled={!canAdd}>Adaugă</button>
      </form>
    </div>
  );
}
