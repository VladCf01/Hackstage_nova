"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/client";
import { btnPrimary, field } from "@/components/fan/ui";

/** Sign-in for the Global Records team (material, approvals, campaign). */
export default function GlobalLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api("/api/global/login", "POST", { username, password });
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.assign(next && next.startsWith("/") && !next.startsWith("//") ? next : "/global");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center px-5">
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-4 rounded-3xl border border-line bg-panel p-6">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-dim">Superurzi Studio</p>
          <h1 className="font-display text-[26px] font-extrabold leading-tight">Global Records</h1>
          <p className="mt-1 text-[13px] text-dim">Material pentru clipperi, aprobări, campanie și cifre, într-un singur loc.</p>
        </div>
        <input className={field} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Utilizator" aria-label="Utilizator"
          autoComplete="username" autoCapitalize="none" spellCheck={false} />
        <input className={field} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Parolă" aria-label="Parolă"
          autoComplete="current-password" />
        {error && <p className="text-[13px] text-red-300">{error}</p>}
        <button type="submit" disabled={busy || !username || !password} className={btnPrimary}>
          {busy ? <><Loader2 size={16} className="animate-spin" /> Se verifică</> : "Intră"}
        </button>
      </form>
    </main>
  );
}
