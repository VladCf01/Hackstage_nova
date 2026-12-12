"use client";
import { useState } from "react";
import { Check, Crown, Lock, PackageCheck } from "lucide-react";
import { api } from "@/lib/client";
import { Sheet } from "./Sheet";
import { Progress } from "./Progress";
import { btnGhost, btnPink, btnPrimary, Card, ErrorLine, SectionTitle, TierTag } from "./ui";
import { dateTime, errText, num } from "./ro";
import type { MemberData } from "./FanApp";
import type { Act, Reward } from "./types";

interface Result { code: string; title: string; balanceAfter: number; member: boolean }

const STATUS: Record<string, string> = { issued: "Cod emis, așteaptă livrarea" };

export function RewardsTab({ data, act, goPass }: { data: MemberData; act: Act; goPass: () => void }) {
  const { me, rewards, redemptions } = data;
  const balance = rewards.balance ?? me.balance;
  const [sel, setSel] = useState<Reward | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const close = () => { setSel(null); setResult(null); setErr(null); };
  async function confirm() {
    if (!sel) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ redemption: { code: string }; reward: { title: string; kind?: string }; balanceAfter: number; tier?: unknown }>(`/api/rewards/${sel.id}/redeem`, "POST", {});
      setResult({ code: r.redemption.code, title: r.reward.title, balanceAfter: r.balanceAfter, member: !!r.tier || r.reward.kind === "room_month" });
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
        {rewards.rewards.map((r) => {
          const unlimited = r.stock_left === null;
          const soldOut = !unlimited && (r.stock_left ?? 0) <= 0;
          const locked = r.tier_only && !rewards.hasTier;
          const missing = Math.max(0, r.cost_points - balance);
          const can = !soldOut && !locked && missing === 0;
          return (
            <Card key={r.id} tone={locked ? "pink" : undefined} className={`!p-3.5 ${soldOut ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="font-display text-[16px] font-bold leading-tight">{r.title}</h3>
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
              {!soldOut && !locked && (
                <div className="mt-3"><Progress value={balance} max={r.cost_points} label="Cât ai din cât costă" /></div>
              )}
              <div className="mt-2 flex min-h-11 items-center justify-between gap-3">
                <p className="text-[13px] text-dim">
                  {soldOut ? <b className="text-foreground">Epuizat</b> : unlimited ? null : <>{num(r.stock_left)} {r.stock_left === 1 ? "rămasă" : "rămase"}</>}
                </p>
                {locked && !soldOut && (
                  <button onClick={goPass} className={`${btnPink} !min-h-11 !px-4 !text-[14px]`}><Lock size={16} aria-hidden /> Deblochează</button>
                )}
                {!locked && !soldOut && missing > 0 && <p className="text-[13px] font-semibold text-foreground">încă {num(missing)}</p>}
                {can && (
                  <button onClick={() => { setSel(r); setErr(null); }} className={`${btnPrimary} !min-h-11 !px-4 !text-[14px]`}>Ia recompensa</button>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {redemptions.length > 0 && (
      <section>
        <SectionTitle aside={<span className="text-[12px] text-dim">{redemptions.length}</span>}>Recompensele mele</SectionTitle>
        {(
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
        )}
      </section>
      )}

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
              <p className="flex items-start gap-3 text-[15px] leading-snug"><PackageCheck size={20} aria-hidden className="mt-0.5 shrink-0 text-accent" /> Echipa label-ului ți-o livrează. Păstrează codul, îl găsești și la „Recompensele mele”.</p>
            )}
            <p className="text-[14px] text-dim">Ți-au rămas {num(result.balanceAfter)} puncte.</p>
            <button onClick={close} className={`${btnPrimary} w-full`}>Gata</button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
