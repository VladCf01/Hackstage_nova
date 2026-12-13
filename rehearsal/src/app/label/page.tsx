"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { AnimatePresence, motion } from "motion/react";
import { ease, spring } from "@/components/motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Film, Link2, Loader2, Mic, Music, RefreshCw, Sparkles, Trash2, Upload, AlertTriangle } from "lucide-react";
import { api } from "@/lib/client";
import { btnGhost, btnPrimary, field } from "@/components/fan/ui";
import { ClipCanvas } from "@/components/fan/ClipCanvas";
import { useKitAssets } from "@/components/fan/kitAssets";
import { wordsFromTimings } from "@/components/fan/captions";
import { GlobalNav } from "@/components/global/GlobalNav";

/**
 * Label zone (Global Records team): add long-form material by upload or link; the pipeline prepares it in the
 * background (transcript, framing, moments); the team reviews the moments and publishes it to Clip Studio.
 */

const KINDS = [
  { id: "song", label: "Videoclip", icon: Music, hint: "refrene, intro, loop-uri, părțile care arată cel mai bine" },
  { id: "podcast", label: "Podcast", icon: Mic, hint: "replici, povești, momente funny și emoționale ale artistului" },
  { id: "concert", label: "Concert", icon: Film, hint: "refrene, intro-uri de piese, momentele în care publicul explodează" },
] as const;

const STEPS: [string, string][] = [
  ["download", "Video 1080p"], ["audio", "Audio"], ["transcribe", "Transcriere"], ["words", "Versuri pe cuvânt"],
  ["energy", "Energie"], ["reframe", "Încadrare 9:16"], ["poster", "Poster"], ["moments", "Momente"], ["ready", "Gata"],
];
const MOMENT_KIND: Record<string, string> = {
  chorus: "Refren", intro: "Intro", loop: "Loop", verse: "Strofă", hype: "Atmosferă", exclusive: "Exclusiv", outro: "Final",
  quote: "Citat", story: "Poveste", reaction: "Funny",
};
const mmss = (s: number) => {
  const t = Math.floor(Math.max(0, s)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), ss = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};

export default function LabelPage() {
  const [data, setData] = useState<{ jobs: any[]; kits: any[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setData(await api("/api/label/material?artist=antonia")); setErr(null); } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const id = setInterval(load, 2000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [load]);

  const kitsById = useMemo(() => new Map((data?.kits ?? []).map((k) => [k.id, k])), [data]);
  // a kit the team took down (status 'rejected') leaves the page with its job card
  const jobs = (data?.jobs ?? []).filter((j) => kitsById.get(j.kit_id)?.status !== "rejected");
  const jobKitIds = new Set((data?.jobs ?? []).map((j) => j.kit_id));
  const published = (data?.kits ?? []).filter((k) => k.status === "approved" && !jobKitIds.has(k.id));

  return (
    <>
    <GlobalNav />
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-5 py-8">
      <header className="flex flex-col gap-1">
        <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-dim">Global Records · Antonia</p>
        <h1 className="font-display text-[28px] font-extrabold leading-tight">Material pentru clipperi</h1>
        <p className="text-[14px] leading-snug text-dim">
          Adaugi un video lung, iar sistemul îl pregătește singur: transcriere, versuri pe cuvânt, încadrare verticală și momentele
          cele mai bune. Tu verifici momentele și îl publici în Clip Studio.
        </p>
      </header>
      {err && <p className="rounded-xl border border-red-500/60 px-3 py-2 text-[13px] text-red-300">{err}</p>}

      <AddMaterial onAdded={load} />

      <section className="flex flex-col gap-3">
        <h2 className="text-[13px] font-semibold uppercase tracking-[.1em] text-dim">În lucru și de verificat</h2>
        {jobs.length ? (
          <AnimatePresence initial={false}>
            {jobs.map((j) => (
              <motion.div key={j.id} layout initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring}>
                <JobCard job={j} kit={kitsById.get(j.kit_id)} reload={load} />
              </motion.div>
            ))}
          </AnimatePresence>
        )
          : <p className="text-[14px] text-dim">Niciun material adăugat încă.</p>}
      </section>

      {published.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[13px] font-semibold uppercase tracking-[.1em] text-dim">Deja în Clip Studio</h2>
          {published.map((k) => (
            <div key={k.id} className="flex items-center gap-3 rounded-2xl border border-line bg-panel p-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {k.poster_url && <img src={k.poster_url} alt="" className="h-12 w-20 rounded-lg object-cover" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold">{k.title}</p>
                <p className="text-[12px] text-dim">{KINDS.find((x) => x.id === k.kind)?.label ?? k.kind} · {k.duration_s ? mmss(k.duration_s) : "?"} · {k.moments.length} momente</p>
              </div>
              <span className="flex items-center gap-1 text-[12px] font-semibold text-accent"><Check size={14} /> Publicat</span>
            </div>
          ))}
        </section>
      )}
    </main>
    </>
  );
}

/* ------------------------------------------------------------------ add */

function AddMaterial({ onAdded }: { onAdded: () => void }) {
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<string>("podcast");
  const [mode, setMode] = useState<"file" | "url">("file");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [upPct, setUpPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const pick = (f: File | null | undefined) => {
    if (!f) return;
    setFile(f);
    if (!title.trim()) setTitle(f.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " "));
  };
  const ready = title.trim() && (mode === "file" ? !!file : /^https?:\/\//i.test(url.trim()));

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api<{ kitId: number }>("/api/label/material", "POST", { title, kind, url: mode === "url" ? url.trim() : undefined });
      if (mode === "file" && file) {
        await new Promise<void>((res, rej) => {
          const x = new XMLHttpRequest();
          x.open("PUT", `/api/label/material/${r.kitId}/upload`);
          x.setRequestHeader("x-filename", encodeURIComponent(file.name));
          x.upload.onprogress = (e) => e.lengthComputable && setUpPct(e.loaded / e.total);
          x.onload = () => (x.status < 300 ? res() : rej(new Error(JSON.parse(x.responseText || "{}")?.error?.message ?? `Upload ${x.status}`)));
          x.onerror = () => rej(new Error("Upload eșuat"));
          x.send(file);
        });
      }
      setTitle(""); setUrl(""); setFile(null); setUpPct(null);
      onAdded();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false); setUpPct(null);
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-3xl border border-line bg-panel p-5">
      <h2 className="font-display text-[18px] font-bold">Adaugă video</h2>

      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Tip material">
        {KINDS.map((k) => (
          <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} onClick={() => setKind(k.id)}
            className={`flex flex-col items-start gap-1 rounded-3xl border p-3 text-left transition-colors duration-200 active:scale-[.98] ${kind === k.id ? "border-accent bg-tint" : "border-line hover:border-white/40"}`}>
            <k.icon size={18} className={kind === k.id ? "text-accent" : "text-dim"} aria-hidden />
            <span className="text-[14px] font-semibold">{k.label}</span>
            <span className="text-[11px] leading-snug text-dim">{k.hint}</span>
          </button>
        ))}
      </div>

      <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titlu (ex. Antonia LIVE la Sala Palatului)" aria-label="Titlu" maxLength={120} />

      <div className="flex gap-2 text-[13px] font-semibold">
        <button type="button" onClick={() => setMode("file")} className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 ${mode === "file" ? "border-accent text-accent" : "border-line text-dim"}`}><Upload size={14} /> Fișier de pe device</button>
        <button type="button" onClick={() => setMode("url")} className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 ${mode === "url" ? "border-accent text-accent" : "border-line text-dim"}`}><Link2 size={14} /> Link</button>
      </div>

      {mode === "file" ? (
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
          onClick={() => input.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-3xl border-2 border-dashed px-4 py-8 text-center transition-[border-color,background-color,transform] duration-200 ${drag ? "scale-[1.01] border-accent bg-tint" : "border-line hover:border-white/40"}`}
          role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && input.current?.click()}
        >
          <Upload size={22} className="text-dim" aria-hidden />
          {file ? <p className="text-[14px] font-semibold">{file.name} <span className="text-dim">· {(file.size / 1e6).toFixed(0)} MB</span></p>
            : <p className="text-[14px] font-semibold">Trage video-ul aici sau apasă ca să-l alegi</p>}
          <p className="text-[12px] text-dim">MP4, MOV, MKV · cât mai mare calitate (1080p sau peste)</p>
          <input ref={input} type="file" accept="video/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        </div>
      ) : (
        <input className={field} type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)}
          placeholder="https://youtube.com/watch?v=… sau link direct la fișier" aria-label="Link video" autoCapitalize="none" spellCheck={false} />
      )}

      {upPct !== null && (
        <div className="flex flex-col gap-1">
          <p className="text-[12px] tabular-nums text-dim">Se urcă video-ul · {Math.round(upPct * 100)}%</p>
          <div className="h-1.5 overflow-hidden rounded-full bg-raise"><motion.div className="h-full origin-left bg-accent" animate={{ scaleX: upPct }} transition={{ duration: 0.3, ease }} /></div>
        </div>
      )}
      {error && <p className="text-[13px] text-red-300">{error}</p>}
      <button type="button" disabled={!ready || busy} onClick={() => void submit()} className={btnPrimary}>
        {busy ? <><Loader2 size={16} className="animate-spin" /> Se trimite</> : <><Sparkles size={16} /> Pregătește pentru clipperi</>}
      </button>
    </section>
  );
}

/* ------------------------------------------------------------------ job */

function JobCard({ job, kit, reload }: { job: any; kit: any; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stepIdx = STEPS.findIndex(([id]) => id === job.step);
  const running = job.status === "running" || job.status === "queued" || job.status === "uploading";
  const review = kit?.status === "pending";
  const live = kit?.status === "approved";
  const failed = job.status === "failed";

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(null); reload(); }
  };

  return (
    <article className="flex flex-col gap-3 rounded-3xl border border-line bg-panel p-4">
      <div className="flex gap-3">
        <div className="h-[68px] w-[120px] shrink-0 overflow-hidden rounded-xl bg-raise">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {(job.step === "ready" || stepIdx > 6) && kit?.poster_url && <img src={kit.poster_url} alt="" className="size-full object-cover" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold">{job.title}</p>
          <p className="text-[12px] text-dim">
            {KINDS.find((x) => x.id === job.kind)?.label ?? job.kind}
            {job.duration_s ? ` · ${mmss(job.duration_s)}` : ""} · {job.source_type === "url" ? "link" : "fișier"}
          </p>
          <p className={`mt-1 text-[12px] font-semibold ${failed ? "text-red-300" : live || review ? "text-accent" : "text-foreground"}`}>
            {failed ? <span className="flex items-center gap-1"><AlertTriangle size={13} /> Eroare: {job.error}</span>
              : live ? "Publicat în Clip Studio"
              : review ? `De verificat · ${kit?.moments ? `${kit.moments.length} momente` : cleanNote(job.message)}`
              : job.status === "uploading" ? "Se așteaptă fișierul"
              : job.status === "queued" ? "La rând (se procesează un video pe rând)"
              : `${STEPS[stepIdx]?.[1] ?? job.step}${job.pct != null ? ` · ${Math.round(job.pct * 100)}%` : ""}${job.message ? ` · ${job.message}` : ""}`}
          </p>
        </div>
      </div>

      {running && (
        <ol className="grid grid-cols-9 gap-1" aria-label="Pașii procesării">
          {STEPS.map(([id, label], i) => {
            const st = i < stepIdx ? "done" : i === stepIdx ? "now" : "todo";
            return (
              <li key={id} title={label} className="flex flex-col gap-1">
                <span className="h-1.5 overflow-hidden rounded-full bg-raise">
                  <motion.span className="block h-full origin-left bg-accent" initial={false}
                    animate={{ scaleX: st === "done" ? 1 : st === "now" ? Math.max(0.06, job.pct ?? 0) : 0 }} transition={{ duration: 0.5, ease }} />
                </span>
                <span className={`truncate text-[10px] ${st === "now" ? "font-semibold text-foreground" : "text-dim"}`}>{label}</span>
              </li>
            );
          })}
        </ol>
      )}

      {failed && (
        <button type="button" className={btnGhost} disabled={!!busy} onClick={() => run("retry", () => api(`/api/label/material/${job.kit_id}/retry`, "POST", {}))}>
          <RefreshCw size={15} /> Reîncearcă
        </button>
      )}

      {kit && (review || live) && (
        <>
          <button type="button" onClick={() => setOpen(!open)} className="self-start text-[13px] font-semibold text-accent underline-offset-4 hover:underline">
            {open ? "Ascunde momentele" : `Vezi momentele (${kit.moments.length})`}
          </button>
          {open && <Moments kit={kit} run={run} busy={busy} />}
          {review && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={`${btnPrimary} flex-1`} disabled={!!busy || kit.moments.length === 0}
                onClick={() => run("publish", () => api(`/api/staff/kits/${kit.id}/approve`, "POST", {}))}>
                <Check size={16} /> Publică pentru clipperi
              </button>
              <button type="button" className={btnGhost} disabled={!!busy}
                onClick={() => run("ai", () => api(`/api/staff/kits/${kit.id}/ai-moments`, "POST", {}))}>
                {busy === "ai" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} {kit.moments.length ? "Alege din nou cu AI" : "Alege momentele cu AI"}
              </button>
            </div>
          )}
        </>
      )}
      {error && <p className="text-[13px] text-red-300">{error}</p>}
    </article>
  );
}

function Moments({ kit, run, busy }: { kit: any; run: (l: string, fn: () => Promise<unknown>) => Promise<void>; busy: string | null }) {
  const [sel, setSel] = useState<number | null>(kit.moments[0]?.id ?? null);
  const assets = useKitAssets(kit.assets, kit.kind);
  const m = kit.moments.find((x: any) => x.id === sel);
  const words = useMemo(() => (m ? wordsFromTimings(assets.words ?? undefined, Number(m.start_s), Number(m.end_s)) : []), [m, assets.words]);
  const frame = (m?.layout === "crop" ? "center" : assets.reframe ? "auto" : "center") as "auto" | "center" | "full";
  const spec = useMemo(() => ({ posX: 50, topText: "", lyricText: "", captionStyle: words.length ? ("01-karaoke" as const) : null, captionWords: words, reframe: assets.reframe, frame }),
    [words, assets.reframe, frame]);
  if (!kit.moments.length) return <p className="text-[13px] text-dim">Niciun moment încă. Alege-le cu AI sau adaugă-le din pagina de staff.</p>;
  return (
    <div className="flex gap-4">
      {m && (
        <ClipCanvas key={m.id} src={kit.video_url} start={Number(m.start_s)} end={Number(m.end_s)} spec={spec} muted={false} className="w-[150px] shrink-0 self-start rounded-2xl border border-line" />
      )}
      <ul className="flex min-w-0 flex-1 flex-col gap-1.5">
        {kit.moments.map((x: any) => (
          <li key={x.id} className={`flex items-start gap-2 rounded-2xl border px-3 py-2 transition-colors duration-200 ${x.id === sel ? "border-accent bg-tint" : "border-line hover:border-white/40"}`}>
            <button type="button" onClick={() => setSel(x.id)} className="min-w-0 flex-1 text-left">
              <span className="flex items-center gap-2">
                {x.kind && <span className={`text-[10px] font-bold uppercase tracking-[.08em] ${x.id === sel ? "text-accent" : "text-dim"}`}>{MOMENT_KIND[x.kind] ?? x.kind}</span>}
                <span className="truncate text-[13px] font-semibold">{x.label}</span>
              </span>
              <span className="block text-[11px] tabular-nums text-dim">{mmss(Number(x.start_s))} · {Math.round(Number(x.end_s) - Number(x.start_s))}s{x.score != null ? ` · scor ${Number(x.score).toFixed(2)}` : ""}</span>
              {x.id === sel && x.why && <span className="mt-0.5 block text-[12px] leading-snug text-dim">{x.why}</span>}
            </button>
            <button type="button" aria-label="Șterge momentul" disabled={!!busy} onClick={() => run("del", () => api(`/api/staff/moments/${x.id}`, "DELETE", {}))}
              className="rounded-lg p-1.5 text-dim hover:text-red-300"><Trash2 size={15} /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Status line without the AI / plan wording older jobs stored ("6 momente alese de AI (abonamentul Claude) · gata de verificat"). */
function cleanNote(msg: string | null | undefined): string {
  return (msg ?? "").replace(/ alese de AI \([^)]*\)/, "").replace(/ · gata de verificat$/, "");
}
