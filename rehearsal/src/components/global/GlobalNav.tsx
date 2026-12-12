"use client";
import { motion } from "motion/react";
import { spring } from "@/components/motion";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { api } from "@/lib/client";

const LINKS: [string, string][] = [["/global", "Acasă"], ["/label", "Material pentru clipperi"], ["/staff", "Aprobări și campanie"]];

/** Top bar shared by the Global staff pages: where you are, who you are, sign out. */
export function GlobalNav() {
  const path = usePathname();
  const router = useRouter();
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    api<{ user: { name: string; username: string } }>("/api/global/me").then((r) => setName(r.user.username)).catch(() => {});
  }, []);
  return (
    <nav className="sticky top-0 z-40 border-b border-line bg-[#0b0b0b]/90 backdrop-blur">
      <div className="mx-auto flex w-full max-w-7xl items-center gap-4 px-5 py-3">
        <Link href="/global" className="flex items-baseline gap-2">
          <span className="font-display text-[15px] font-extrabold tracking-tight">GLOBAL</span>
          <span className="hidden text-[11px] font-semibold uppercase tracking-[.14em] text-dim md:inline">Nova Studio</span>
        </Link>
        <div className="flex flex-1 gap-1 overflow-x-auto text-[13px] font-semibold [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {LINKS.map(([href, label]) => {
            const on = path === href || (href !== "/global" && path.startsWith(href));
            return (
              <Link key={href} href={href} className={`relative whitespace-nowrap rounded-full px-3 py-1.5 transition-colors duration-200 ${on ? "text-black" : "text-dim hover:text-foreground"}`}>
                {on && <motion.span layoutId="global-pill" transition={spring} className="absolute inset-0 rounded-full bg-accent" aria-hidden />}
                <span className="relative">{label}</span>
              </Link>
            );
          })}
        </div>
        {name && <span className="hidden text-[12px] text-dim sm:block">{name}</span>}
        <button
          type="button"
          aria-label="Ieși din cont"
          onClick={async () => { await api("/api/global/logout", "POST", {}).catch(() => {}); router.replace("/global/login"); }}
          className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[12px] font-semibold text-dim hover:text-foreground"
        >
          <LogOut size={14} aria-hidden /> <span className="hidden sm:inline">Ieși</span>
        </button>
      </div>
    </nav>
  );
}
