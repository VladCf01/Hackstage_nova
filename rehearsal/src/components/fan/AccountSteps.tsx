"use client";
import { useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { api } from "@/lib/client";
import { btnWhite, ErrorLine, field } from "./ui";
import { errText } from "./ro";

export interface AccountResult { created: boolean; name: string }

/**
 * Logging in or making an account: phone and code first; a known number is logged in straight away, a new one
 * goes on to name, city and age. Used by a room's entry screen (which then joins the room) and by "Cont" on the
 * front page (which only logs in).
 */
export function AccountSteps({ onBack, onDone, doneLabel, busyLabel }: {
  onBack: () => void;
  onDone: (r: AccountResult) => void | Promise<void>;
  doneLabel: string;
  busyLabel: string;
}) {
  const [step, setStep] = useState<"phone" | "details">("phone");
  const [f, setF] = useState({ phone: "", code: "", name: "", city: "", age: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function guard(fn: () => Promise<void>) {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }
  const login = async (extra: Record<string, string>) => {
    const r = await api<{ fan: { name: string }; created: boolean }>("/api/auth/login", "POST", { phone: f.phone, code: f.code, ...extra });
    await onDone({ created: r.created, name: r.fan.name });
  };
  const phoneStep = () =>
    guard(async () => {
      const r = await api<{ exists: boolean }>("/api/auth/phone-check", "POST", { phone: f.phone, code: f.code });
      if (r.exists) await login({});
      else setStep("details");
    });
  const detailsStep = () => guard(() => login({ name: f.name.trim(), city: f.city.trim(), age: f.age }));

  return (
    <>
      <div className="flex items-center justify-between text-[12px] font-semibold uppercase tracking-[.14em] text-dim">
        <button
          onClick={() => { setErr(null); if (step === "details") setStep("phone"); else onBack(); }}
          className="-ml-2 flex min-h-11 items-center gap-1.5 px-2 text-dim hover:text-foreground"
        >
          <ArrowLeft size={16} aria-hidden /> Înapoi
        </button>
      </div>

      {step === "phone" && (
        <form className="fan-fade-in flex flex-1 flex-col pt-10" onSubmit={(e) => { e.preventDefault(); void phoneStep(); }}>
          <h1 className="font-display text-[34px] font-extrabold leading-[1.08]">Cum te <span className="text-accent">găsim?</span></h1>
          <div className="mt-8 flex flex-col gap-4">
            <label className="flex flex-col gap-2 text-[13px] font-semibold uppercase tracking-wide text-dim">
              Telefon
              <input className={field} type="tel" inputMode="tel" autoComplete="tel" placeholder="07xx xxx xxx" value={f.phone} onChange={set("phone")} />
            </label>
            <label className="flex flex-col gap-2 text-[13px] font-semibold uppercase tracking-wide text-dim">
              <span>Cod</span>
              <input className={field} inputMode="numeric" autoComplete="one-time-code" placeholder="0000" value={f.code} onChange={set("code")} />
            </label>
          </div>
          <div className="mt-auto flex flex-col gap-3 pt-8">
            {err && <ErrorLine>{err}</ErrorLine>}
            <button className={btnWhite} disabled={busy || !f.phone.trim() || !f.code.trim()}>
              {busy ? "Verificăm..." : "Continuă"} <ArrowRight size={18} />
            </button>
          </div>
        </form>
      )}

      {step === "details" && (
        <form className="fan-fade-in flex flex-1 flex-col pt-10" onSubmit={(e) => { e.preventDefault(); void detailsStep(); }}>
          <h1 className="font-display text-[34px] font-extrabold leading-[1.08]">Cine <span className="text-accent">ești?</span></h1>
          <div className="mt-8 flex flex-col gap-4">
            <label className="flex flex-col gap-2 text-[13px] font-semibold uppercase tracking-wide text-dim">
              Nume
              <input className={field} autoComplete="name" placeholder="Prenume și nume" value={f.name} onChange={set("name")} />
            </label>
            <label className="flex flex-col gap-2 text-[13px] font-semibold uppercase tracking-wide text-dim">
              Oraș
              <input className={field} autoComplete="address-level2" placeholder="Unde locuiești?" value={f.city} onChange={set("city")} />
            </label>
            <label className="flex flex-col gap-2 text-[13px] font-semibold uppercase tracking-wide text-dim">
              Vârstă
              <input className={field} inputMode="numeric" placeholder="Câți ani ai?" value={f.age} onChange={(e) => setF({ ...f, age: e.target.value.replace(/\D/g, "").slice(0, 3) })} />
            </label>
          </div>
          <div className="mt-auto flex flex-col gap-3 pt-8">
            {err && <ErrorLine>{err}</ErrorLine>}
            <button className={btnWhite} disabled={busy || !f.name.trim() || !f.city.trim() || !f.age}>
              {busy ? busyLabel : doneLabel} <ArrowRight size={18} />
            </button>
          </div>
        </form>
      )}
    </>
  );
}
