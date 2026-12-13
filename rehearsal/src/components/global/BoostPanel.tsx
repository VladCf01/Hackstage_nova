"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Zap } from "lucide-react";
import { api } from "@/lib/client";

interface Row { id: number; slug: string; name: string; roomOpen: boolean; fans: number; boost: { multiplier: number; until: string | null } | null }

const PRESETS = [1.25, 1.5, 2, 3];
const mult = (m: number) => `×${String(m).replace(".", ",")}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("ro-RO", { day: "numeric", month: "short", year: "numeric" });

/**
 * Points bonus per artist for the Global team: pick one or more artists, a multiplier and (optionally) an end date.
 * Only view points are multiplied, and only for clips sent while the bonus is on.
 */
export function BoostPanel() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [m, setM] = useState(2);
  const [custom, setCustom] = useState("");
  const [until, setUntil] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ artists: Row[] }>("/api/staff/boosts").catch(() => null);
    if (r) setRows(r.artists);
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const value = custom.trim() ? Number(custom.replace(",", ".")) : m;
  const save = async (ids: number[], multiplier: number, end: string | null) => {
    setBusy(true); setMsg(null);
    try {
      const r = await api<{ artists: Row[] }>("/api/staff/boosts", "POST", {
        artistIds: ids, multiplier, until: end ? new Date(`${end}T23:59:59`).toISOString() : null,
      });
      setRows(r.artists);
      setPicked([]);
      setMsg({ ok: true, text: multiplier > 1 ? `Bonus ${mult(multiplier)} pornit pentru ${ids.length === 1 ? "un artist" : `${ids.length} artiști`}.` : "Bonus oprit." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Nu s-a putut salva" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-3xl border border-line bg-panel p-5">
      <div>
        <h2 className="flex items-center gap-2 font-display text-[19px] font-bold"><Zap size={20} className="text-accent" aria-hidden /> Puncte bonus pe artist</h2>
        <p className="text-[14px] leading-snug text-dim">
          Alege unul sau mai mulți artiști și cât înmulțești punctele. Se aplică doar punctelor din vizualizări, pentru clipurile trimise cât timp bonusul e pornit. Bugetul campaniei rămâne același.
        </p>
      </div>

      <ul className="flex flex-col divide-y divide-line">
        {rows === null && <li className="py-3 text-[14px] text-dim">Se încarcă…</li>}
        {rows?.map((a) => {
          const on = picked.includes(a.id);
          return (
            <li key={a.id} className="flex items-center gap-3 py-2.5">
              <button type="button" aria-pressed={on} aria-label={`Alege ${a.name}`}
                onClick={() => setPicked((p) => (on ? p.filter((x) => x !== a.id) : [...p, a.id]))}
                className={`flex size-6 shrink-0 items-center justify-center rounded-md border-2 ${on ? "border-accent bg-accent text-black" : "border-line"}`}>
                {on && <Check size={14} strokeWidth={3.5} />}
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">{a.name}</p>
                <p className="text-[12px] text-dim">{a.fans} fani{a.roomOpen ? "" : " · în curând"}</p>
              </div>
              {a.boost ? (
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-accent px-2.5 py-0.5 text-[13px] font-bold text-black">{mult(a.boost.multiplier)}</span>
                  <span className="hidden text-[12px] text-dim sm:inline">{a.boost.until ? `până pe ${day(a.boost.until)}` : "fără dată de final"}</span>
                  <button type="button" disabled={busy} onClick={() => save([a.id], 1, null)}
                    className="rounded-full border border-line px-3 py-1 text-[13px] font-semibold hover:border-accent">Oprește</button>
                </div>
              ) : (
                <span className="text-[13px] text-dim">fără bonus</span>
              )}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col gap-3 border-t border-line pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-semibold text-dim">Multiplicator</span>
          {PRESETS.map((p) => (
            <button key={p} type="button" onClick={() => { setM(p); setCustom(""); }}
              className={`rounded-full border px-3 py-1 text-[14px] font-bold ${!custom.trim() && m === p ? "border-accent bg-accent text-black" : "border-line"}`}>
              {mult(p)}
            </button>
          ))}
          <input value={custom} onChange={(e) => setCustom(e.target.value)} inputMode="decimal" placeholder="altă valoare"
            aria-label="Altă valoare a multiplicatorului" className="w-28 rounded-full border border-line bg-transparent px-3 py-1 text-[14px]" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[13px] font-semibold text-dim" htmlFor="boost-until">Până pe (opțional)</label>
          <input id="boost-until" type="date" value={until} onChange={(e) => setUntil(e.target.value)}
            className="rounded-full border border-line bg-transparent px-3 py-1 text-[14px] [color-scheme:dark]" />
          <button type="button" disabled={busy || picked.length === 0 || !(value > 1)} onClick={() => save(picked, value, until || null)}
            className="ml-auto inline-flex min-h-10 items-center gap-2 rounded-full bg-accent px-4 text-[14px] font-bold text-black disabled:opacity-40">
            {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}
            Pornește {Number.isFinite(value) && value > 1 ? mult(value) : ""} {picked.length > 0 ? `pentru ${picked.length === 1 ? "1 artist" : `${picked.length} artiști`}` : ""}
          </button>
        </div>
        {msg && <p className={`text-[13px] ${msg.ok ? "text-accent" : "text-red-400"}`} role="status">{msg.text}</p>}
      </div>
    </section>
  );
}
