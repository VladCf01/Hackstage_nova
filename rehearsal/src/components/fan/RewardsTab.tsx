"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Crown, Lock, PackageCheck, Ticket } from "lucide-react";
import { api } from "@/lib/client";
import { Sheet } from "./Sheet";
import { Progress } from "./Progress";
import { btnGhost, btnPink, btnPrimary, Card, ErrorLine, SectionTitle, TierTag } from "./ui";
import { dateTime, errText, num, shortDay } from "./ro";
import type { MemberData } from "./FanApp";
import type { Act, Reward, RewardKind } from "./types";

interface Result { code: string; title: string; balanceAfter: number; member: boolean; kind: string }

const AFTER: Partial<Record<RewardKind, string>> = {
  shop_credit: "Folosește codul la shop.globalrecords.com.",
  ticket: "Arăți codul la intrare.",
  day_pass: "Arăți codul la intrare.",
  access: "Arăți codul la intrare.",
  upgrade: "Arăți codul la intrare.",
  signed: "Vine acasă, prin curier.",
  merch: "Vine acasă, prin curier.",
  early_listen: "Piesa apare aici cu 48 de ore înainte de lansare.",
  experience: "Te sunăm cu detaliile.",
};

const STATUS: Record<string, string> = { issued: "Cod emis, așteaptă livrarea" };

type Filter = "all" | "can" | Reward["shelf"];

/**
 * Filter chips in one row that scrolls sideways. A visible thin scrollbar and arrow buttons
 * show there is more to the left/right, and tapping a chip that is half off-screen scrolls it fully into view.
 */
function ChipRow({ chips, filter, onPick }: { chips: { id: Filter; label: string; n: number }[]; filter: Filter; onPick: (f: Filter) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    measure();
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);

    // Laptop: phones swipe natively, but a mouse cannot. Let the mouse drag the row,
    // and turn the vertical wheel into sideways scroll while the pointer is over it.
    let down = false, startX = 0, startLeft = 0, moved = false;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      down = true; moved = false; startX = e.clientX; startLeft = el.scrollLeft;
    };
    const onMove = (e: PointerEvent) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 5) { moved = true; el.style.cursor = "grabbing"; }
      if (moved) el.scrollLeft = startLeft - dx;
    };
    const onUp = () => { down = false; el.style.cursor = ""; };
    // A drag must not also pick the chip it started on.
    const onClick = (e: MouseEvent) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } };
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // trackpad sideways swipe: native
      const max = el.scrollWidth - el.clientWidth;
      if ((e.deltaY > 0 && el.scrollLeft >= max - 1) || (e.deltaY < 0 && el.scrollLeft <= 0)) return; // at an end: let the page scroll
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    el.addEventListener("click", onClick, true);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      el.removeEventListener("click", onClick, true);
      el.removeEventListener("wheel", onWheel);
    };
  }, [measure, chips.length]);

  const step = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.7, behavior: "smooth" });
  const pick = (id: Filter, btn: HTMLButtonElement) => {
    onPick(id);
    btn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  };

  const arrow = "absolute top-0 z-10 flex h-10 w-11 items-center text-foreground";
  return (
    <div className="relative -mx-5">
      <div
        ref={ref}
        onScroll={measure}
        role="group"
        aria-label="Filtrează recompensele"
        className="flex cursor-grab select-none gap-2 overflow-x-auto scroll-px-5 px-5 pb-2.5 [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin]"
      >
        {chips.map((c) => (
          <button
            key={c.id}
            onClick={(e) => pick(c.id, e.currentTarget)}
            aria-pressed={filter === c.id}
            className={`flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[14px] font-semibold transition-colors duration-150 ${filter === c.id ? "border-accent bg-accent text-black" : "border-line text-dim hover:text-foreground"}`}
          >
            {c.label} <span className={filter === c.id ? "text-black/60" : "text-dim"}>{c.n}</span>
          </button>
        ))}
      </div>
      {edges.left && (
        <button onClick={() => step(-1)} aria-label="Filtrele din stânga" className={`${arrow} left-0 justify-start bg-gradient-to-r from-background via-background/90 to-transparent pl-1.5`}>
          <ChevronLeft size={20} aria-hidden />
        </button>
      )}
      {edges.right && (
        <button onClick={() => step(1)} aria-label="Filtrele din dreapta" className={`${arrow} right-0 justify-end bg-gradient-to-l from-background via-background/90 to-transparent pr-1.5`}>
          <ChevronRight size={20} aria-hidden />
        </button>
      )}
    </div>
  );
}

export function RewardsTab({ data, act, goPass }: { data: MemberData; act: Act; goPass: () => void }) {
  const { me, rewards, redemptions } = data;
  const artistName = data.artist.artist.name;
  const sections: { shelf: Reward["shelf"]; title: string; chip: string }[] = [
    { shelf: "label", title: "De la label", chip: "Label" },
    { shelf: "artist", title: `De la ${artistName}`, chip: artistName },
    { shelf: "show", title: "La concert", chip: "Concert" },
    { shelf: "top", title: "Premiul mare", chip: "Premiul mare" },
  ];
  const balance = rewards.balance ?? me.balance;
  const [sel, setSel] = useState<Reward | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [codesOpen, setCodesOpen] = useState(false);

  /** Same rules as the card's button: in stock, unlocked, not already taken, and affordable now. */
  const canTake = (r: Reward) => {
    const soldOut = r.stock_left !== null && (r.stock_left ?? 0) <= 0;
    return !soldOut && !(r.tier_only && !rewards.hasTier) && !r.limitReached && r.cost_points <= balance;
  };
  const affordable = rewards.rewards.filter(canTake).length;
  const allChips: { id: Filter; label: string; n: number }[] = [
    { id: "all", label: "Toate", n: rewards.rewards.length },
    { id: "can", label: "Îți permiți", n: affordable },
    ...sections.map(({ shelf, chip }): { id: Filter; label: string; n: number } => ({ id: shelf, label: chip, n: rewards.rewards.filter((r) => r.shelf === shelf).length })),
  ];
  const chips = allChips.filter((c) => c.n > 0 || c.id === "can");

  const close = () => { setSel(null); setResult(null); setErr(null); };
  async function confirm() {
    if (!sel) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ redemption: { code: string }; reward: { title: string; kind?: string }; balanceAfter: number; tier?: unknown }>(`/api/rewards/${sel.id}/redeem`, "POST", {});
      setResult({ code: r.redemption.code, title: r.reward.title, balanceAfter: r.balanceAfter, member: !!r.tier || r.reward.kind === "room_month", kind: r.reward.kind ?? "" });
      await act(async () => null);
    } catch (e) {
      setErr(errText(e));
      await act(async () => null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="sr-only">Recompense</h1>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[14px] text-dim">Ai <b className="font-display text-[17px] text-foreground">{num(balance)}</b> puncte</p>
          {redemptions.length > 0 && (
            <button onClick={() => setCodesOpen(true)} className={`${btnGhost} !min-h-11 !px-3.5 !text-[14px]`}>
              <Ticket size={16} aria-hidden /> Codurile mele ({redemptions.length})
            </button>
          )}
        </div>
        <ChipRow chips={chips} filter={filter} onPick={setFilter} />
      </div>

      {filter === "can" && affordable === 0 && (
        <p className="text-[15px] text-dim">Încă nu-ți permiți nimic. Fă un clip în Clip Studio și strângi puncte din vizualizări.</p>
      )}

      {sections.map(({ shelf, title }) => {
        if (filter !== "all" && filter !== "can" && filter !== shelf) return null;
        const list = rewards.rewards.filter((r) => r.shelf === shelf && (filter !== "can" || canTake(r)));
        if (list.length === 0) return null;
        return (
      <section key={shelf}>
        <SectionTitle>{title}</SectionTitle>
      <div className="flex flex-col gap-3">
        {list.map((r) => {
          const unlimited = r.stock_left === null;
          const soldOut = !unlimited && (r.stock_left ?? 0) <= 0;
          const locked = r.tier_only && !rewards.hasTier;
          const missing = Math.max(0, r.cost_points - balance);
          const taken = !!r.limitReached;
          const can = !soldOut && !locked && !taken && missing === 0;
          return (
            <Card key={r.id} tone={locked ? "pink" : undefined} className={`!p-3.5 ${soldOut ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="font-display text-[16px] font-bold leading-tight">{r.title}</h3>
                  {r.event_date && <p className="mt-1 text-[13px] text-dim">{r.venue ? `${r.venue} · ` : ""}{shortDay(r.event_date)}</p>}
                  {(r.tier_only || r.sponsor_name) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      {r.tier_only && <TierTag>Doar membri</TierTag>}
                      {r.sponsor_name && <span className="rounded-full border border-line px-2 py-0.5 text-[12px] font-semibold uppercase tracking-wide text-dim">{r.sponsor_name}</span>}
                    </div>
                  )}
                </div>
                <p className="shrink-0 text-right font-display text-[20px] font-extrabold leading-none">
                  {num(r.cost_points)}
                  <span className="ml-1 text-[12px] font-semibold text-dim">pct</span>
                </p>
              </div>
              {!soldOut && !locked && !taken && (
                <div className="mt-3"><Progress value={balance} max={r.cost_points} label="Cât ai din cât costă" /></div>
              )}
              <div className="mt-2 flex min-h-11 items-center justify-between gap-3">
                <p className="text-[13px] text-dim">
                  {soldOut ? <b className="text-foreground">Epuizat</b> : unlimited ? null : <>{num(r.stock_left)} {r.stock_left === 1 ? "rămasă" : "rămase"}</>}
                </p>
                {locked && !soldOut && (
                  <button onClick={goPass} className={`${btnPink} !min-h-11 !px-4 !text-[14px]`}><Lock size={16} aria-hidden /> Deblochează</button>
                )}
                {!locked && !soldOut && !taken && missing > 0 && <p className="text-[13px] font-semibold text-foreground">încă {num(missing)}</p>}
                {taken && <p className="text-[14px] font-semibold text-foreground">Luată</p>}
                {can && (
                  <button onClick={() => { setSel(r); setErr(null); }} className={`${btnPrimary} fan-shine !min-h-11 !px-4 !text-[14px]`}>Ia recompensa</button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      </section>
        );
      })}

      <Sheet open={codesOpen} onClose={() => setCodesOpen(false)} title="Codurile mele">
        <div className="flex flex-col gap-3">
          {redemptions.map((d) => (
            <Card key={d.id}>
              <div className="flex items-center justify-between gap-3">
                <p className="text-[15px] font-semibold leading-snug">{d.reward_title}</p>
                <p className="shrink-0 font-display text-[20px] font-extrabold tracking-[.12em] text-accent">{d.code}</p>
              </div>
              <p className="mt-1.5 text-[13px] text-dim">{STATUS[d.status] ?? d.status} · −{num(d.points_spent)} puncte · {dateTime(d.created_at)}</p>
            </Card>
          ))}
        </div>
      </Sheet>

      <Sheet open={!!sel} onClose={close} title={result ? "Gata, e a ta" : "Confirmă"}>
        {sel && !result && (
          <div className="flex flex-col gap-5">
            <div>
              <h3 className="font-display text-[20px] font-bold leading-tight">{sel.title}</h3>
              {sel.description && sel.description !== sel.title && <p className="mt-1.5 text-[14px] text-dim">{sel.description}</p>}
            </div>
            <dl className="divide-y divide-line rounded-xl border border-line bg-black text-[15px]">
              <div className="flex justify-between px-4 py-3"><dt className="text-dim">Costă</dt><dd className="font-display font-bold">{num(sel.cost_points)} puncte</dd></div>
              <div className="flex justify-between px-4 py-3"><dt className="text-dim">Ai acum</dt><dd className="font-display font-bold">{num(balance)}</dd></div>
              <div className="flex justify-between px-4 py-3"><dt className="text-dim">Rămâi cu</dt><dd className="font-display font-bold text-accent">{num(balance - sel.cost_points)}</dd></div>
            </dl>
            {err && <ErrorLine>{err}</ErrorLine>}
            <div className="flex gap-3">
              <button onClick={close} className={`${btnGhost} !min-h-12 flex-1`}>Renunț</button>
              <button onClick={confirm} disabled={busy} className={`${btnPrimary} flex-[2]`}>{busy ? "Se procesează..." : "Confirmă"}</button>
            </div>
          </div>
        )}
        {result && (
          <div className="flex flex-col gap-5">
            <p className="flex items-center gap-2 text-[15px] text-dim"><Check size={18} aria-hidden className="text-accent" /> {result.title}</p>
            <div className="rounded-2xl border border-accent bg-[#10150a] px-4 py-8 text-center">
              <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-dim">Codul tău</p>
              <p className="mt-3 font-display text-[52px] font-extrabold leading-none tracking-[.14em] text-accent">{result.code}</p>
            </div>
            {result.member ? (
              <p className="flex items-start gap-3 text-[15px] leading-snug"><Crown size={20} aria-hidden className="mt-0.5 shrink-0 text-pink" /> Ești membru acum.</p>
            ) : (
              AFTER[result.kind as RewardKind] && (
                <p className="flex items-start gap-3 text-[15px] leading-snug"><PackageCheck size={20} aria-hidden className="mt-0.5 shrink-0 text-accent" /> {AFTER[result.kind as RewardKind]}</p>
              )
            )}
            <p className="text-[14px] text-dim">Ți-au rămas {num(result.balanceAfter)} puncte.</p>
            <button onClick={close} className={`${btnPrimary} w-full`}>Gata</button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
