"use client";
import { useState } from "react";
import { Check } from "lucide-react";
import { api } from "@/lib/client";
import { Sheet } from "./Sheet";
import { btnGhost, btnPrimary, ErrorLine, field } from "./ui";
import { errText, platformLabel } from "./ro";
import type { Account, Act, PlatformId } from "./types";

export const PLATFORM_IDS: PlatformId[] = ["tiktok", "instagram", "youtube"];

/** Handle field + "Conectează". Connect is mocked, no OAuth. */
export function ConnectForm({ platform, act, onDone }: { platform: PlatformId; act: Act; onDone?: () => void }) {
  const [handle, setHandle] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/accounts", "POST", { platform, handle });
      await act(async () => {});
      onDone?.();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="flex flex-col gap-3">
      <input
        className={field}
        value={handle}
        onChange={(e) => setHandle(e.target.value)}
        placeholder="@handle"
        aria-label={`Handle ${platformLabel(platform)}`}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      {err && <ErrorLine>{err}</ErrorLine>}
      <button type="submit" disabled={busy || handle.trim().length < 2} className={btnPrimary}>Conectează</button>
    </form>
  );
}

/** One chip per platform; tap opens connect (not connected) or disconnect (connected). */
export function AccountsRow({ accounts, act }: { accounts: Account[]; act: Act }) {
  const [open, setOpen] = useState<PlatformId | null>(null);
  const cur = open ? accounts.find((a) => a.platform === open) : undefined;
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {PLATFORM_IDS.map((p) => {
          const a = accounts.find((x) => x.platform === p);
          return (
            <button
              key={p}
              type="button"
              onClick={() => setOpen(p)}
              className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl border px-2 text-[13px] font-semibold transition-colors duration-150 ${a ? "border-accent/60 text-foreground" : "border-line text-dim hover:border-dim"}`}
            >
              <span className="flex items-center gap-1">
                {platformLabel(p)}
                {a && <Check size={14} strokeWidth={3} className="text-accent" aria-label="conectat" />}
              </span>
              {a ? (
                <span className="max-w-full truncate text-[12px] font-medium text-dim">@{a.handle}</span>
              ) : (
                <span className="text-[12px] text-accent">Conectează</span>
              )}
            </button>
          );
        })}
      </div>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? platformLabel(open) : ""}>
        {open && (cur ? (
          <div className="flex flex-col gap-4">
            <p className="font-display text-[20px] font-bold">@{cur.handle}</p>
            <button
              type="button"
              className={btnGhost}
              onClick={async () => {
                await act(() => api("/api/accounts", "DELETE", { platform: open }));
                setOpen(null);
              }}
            >
              Deconectează
            </button>
          </div>
        ) : (
          <ConnectForm platform={open} act={act} onDone={() => setOpen(null)} />
        ))}
      </Sheet>
    </>
  );
}
