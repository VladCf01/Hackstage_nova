"use client";
import { useState } from "react";
import Link from "next/link";
import { ChevronRight, LogOut } from "lucide-react";
import { Sheet } from "./Sheet";
import { AccountsRow } from "./Accounts";
import { btnGhost, SectionTitle, TierTag } from "./ui";
import type { Act, Me } from "./types";

/** Up to two letters from the fan's name, for the avatar. */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
      className="flex shrink-0 items-center justify-center rounded-full border border-line bg-raise font-display font-bold leading-none text-foreground"
    >
      {initialsOf(name)}
    </span>
  );
}

/** The fan's own sheet: who they are, connected accounts, their rooms, log out. */
export function ProfileSheet({
  open, onClose, me, act, onLogout,
}: { open: boolean; onClose: () => void; me: Me & { fan: { phone?: string } }; act: Act; onLogout: () => Promise<void> }) {
  const [leaving, setLeaving] = useState(false);
  const memberOf = new Set(me.activeTiers.map((t) => t.artist_slug));
  const details = [me.fan.city, me.fan.age ? `${me.fan.age} ani` : null].filter(Boolean).join(" · ");

  const logout = async () => {
    if (leaving) return;
    setLeaving(true);
    try {
      await onLogout();
      onClose();
    } finally {
      setLeaving(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Profilul tău">
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-4">
          <Avatar name={me.fan.name} size={56} />
          <div className="min-w-0">
            <p className="truncate font-display text-[20px] font-bold leading-tight">{me.fan.name}</p>
            {details && <p className="mt-0.5 text-[14px] text-dim">{details}</p>}
            {me.fan.phone && <p className="text-[13px] text-dim">{me.fan.phone}</p>}
          </div>
        </div>

        <section>
          <SectionTitle>Conturi conectate</SectionTitle>
          <AccountsRow accounts={me.accounts ?? []} act={act} />
        </section>

        {me.memberships.length > 0 && (
          <section>
            <SectionTitle>Camerele tale</SectionTitle>
            <ul className="-my-1 divide-y divide-line">
              {me.memberships.map((m) => (
                <li key={m.artist.slug}>
                  <Link href={`/${m.artist.slug}`} onClick={onClose} className="flex min-h-12 items-center justify-between gap-3 py-2">
                    <span className="font-display text-[15px] font-bold uppercase">{m.artist.name}</span>
                    <span className="flex items-center gap-2">
                      {memberOf.has(m.artist.slug) ? <TierTag>Membru</TierTag> : <span className="text-[13px] text-dim">Urmărești</span>}
                      <ChevronRight size={16} aria-hidden className="text-dim" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <button onClick={logout} disabled={leaving} className={`${btnGhost} w-full`}>
          <LogOut size={18} aria-hidden /> Ieși din cont
        </button>
      </div>
    </Sheet>
  );
}
