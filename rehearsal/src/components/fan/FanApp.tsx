"use client";
import { motion } from "motion/react";
import { ease, spring } from "../motion";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, ChevronLeft, Clapperboard, Gift, Info, MessagesSquare, Ticket, Trophy, Zap } from "lucide-react";
import { Leaderboard } from "./Leaderboard";
import { api, usePoll } from "@/lib/client";
import { loadFan } from "./data";
import { ClockOffset } from "./clock";
import { Entry, type JoinResult } from "./Entry";
import { ToastProvider, useToast } from "./Toast";
import { Sheet } from "./Sheet";
import { HowItWorks } from "./HowItWorks";
import { AnimatedNumber } from "./AnimatedNumber";
import { FullHistory, PassTab } from "./PassTab";
import { RoomTab } from "./RoomTab";
import { StudioTab } from "./StudioTab";
import { RewardsTab } from "./RewardsTab";
import { DropsTab, AlertList } from "./DropsTab";
import { Avatar, ProfileSheet } from "./ProfileSheet";
import { errText, REASON_TOAST, signed } from "./ro";
import type { Act, Extras, FanData, Me, Tab } from "./types";

export type MemberData = FanData & { me: Me; extras: Extras };

/** Header buttons: a rounded square with a thin outline. */
const iconBtn = "flex size-10 shrink-0 items-center justify-center rounded-xl border border-line text-foreground transition-colors duration-150 hover:border-white/60 max-[389px]:size-9";

// `short` is what the pink pill of the open tab shows when the full name is too wide for the bar.
const TABS: { id: Tab; label: string; short?: string; Icon: typeof Ticket }[] = [
  { id: "pass", label: "Pass", Icon: Ticket },
  { id: "room", label: "Cameră", Icon: MessagesSquare },
  { id: "studio", label: "Clip Studio", short: "Studio", Icon: Clapperboard },
  { id: "rewards", label: "Recompense", Icon: Gift },
  { id: "drops", label: "Drops", Icon: Zap },
];

export function FanApp({ slug }: { slug: string }) {
  return (
    <ToastProvider>
      <Inner slug={slug} />
    </ToastProvider>
  );
}

function Inner({ slug }: { slug: string }) {
  const toast = useToast();
  const { data, error, reload } = usePoll(() => loadFan(slug));
  const [tab, setTab] = useState<Tab>("pass");
  const [welcome, setWelcome] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [allPoints, setAllPoints] = useState(false);
  const [how, setHow] = useState(false);
  const [topOpen, setTopOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [freshAlerts, setFreshAlerts] = useState<number[]>([]);
  const seen = useRef<Map<number, string> | null>(null);

  // What changed in the points since the last poll: say it out loud.
  useEffect(() => {
    if (!data?.member) return;
    const recs = [...data.points].sort((a, b) => a.id - b.id);
    if (seen.current === null) {
      seen.current = new Map(recs.map((r) => [r.id, r.status]));
      return;
    }
    const prev = seen.current;
    const fresh = new Map<string, number>();
    let released = 0;
    for (const r of recs) {
      const was = prev.get(r.id);
      if (was === undefined && r.reason !== "redeem" && r.status !== "reversed") {
        const k = `${r.status}|${r.reason}`;
        fresh.set(k, (fresh.get(k) ?? 0) + r.delta);
      } else if (was === "pending" && r.status === "confirmed") released += r.delta;
      prev.set(r.id, r.status);
    }
    const lines: string[] = [];
    for (const [k, d] of fresh) {
      const [status, reason] = k.split("|");
      const what = REASON_TOAST[reason] ?? reason;
      lines.push(status === "pending" ? `${signed(d)} puncte în așteptare · ${what}` : `${signed(d)} puncte · ${what}`);
    }
    if (released > 0) lines.push(`${signed(released)} puncte confirmate · vizualizări verificate`);
    lines.slice(-3).forEach((l) => toast(l));
  }, [data, toast]);

  const act: Act = useCallback(
    async (fn) => {
      try {
        return await fn();
      } catch (e) {
        toast(errText(e), "error");
      } finally {
        await reload();
      }
    },
    [reload, toast],
  );

  // direction of the last tab change (+1 right, -1 left), so the new tab slides in from where it sits in the bar
  const [dir, setDir] = useState(0);
  const changeTab = (t: Tab) => {
    const from = TABS.findIndex((x) => x.id === tab), to = TABS.findIndex((x) => x.id === t);
    setDir(to === from ? 0 : to > from ? 1 : -1);
    setTab(t);
    window.scrollTo({ top: 0 });
  };

  if (!data) {
    return (
      <main className="mx-auto flex w-full max-w-[430px] flex-1 flex-col justify-center px-6">
        <p className={`font-display text-[15px] font-semibold uppercase tracking-wide ${error ? "text-red-300" : "text-dim fan-pulse"}`}>
          {error ? "Nu ne putem conecta" : "Se încarcă"}
        </p>
        {error && <p className="mt-2 text-[14px] text-dim">Verifică netul. Mai încercăm o dată.</p>}
      </main>
    );
  }

  const missing = !data.artist?.artist;
  if (missing) return null;

  const onJoined = async (r: JoinResult) => {
    seen.current = null;
    if (r.joined) setWelcome(true);
    setTab("pass");
    await reload();
  };

  if (!data.me || !data.member || !data.extras) {
    return (
      <ClockOffset.Provider value={data.clockOffset}>
        <Entry slug={slug} data={data} onDone={onJoined} />
      </ClockOffset.Provider>
    );
  }
  const d = data as MemberData;
  const unread = d.me.unreadAlerts.length;

  const openAlerts = async () => {
    setFreshAlerts(d.me.unreadAlerts.map((a) => a.id));
    setAlertsOpen(true);
    if (unread > 0) {
      await api("/api/alerts/read", "POST", {}).catch(() => {});
      await reload();
    }
  };

  return (
    <ClockOffset.Provider value={d.clockOffset}>
      <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col border-line bg-background min-[431px]:border-x">
        {/* Below 375px (small Androids) the header tightens so the artist name is not cut; 375px+ is unchanged. */}
        <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-2 border-b border-line bg-background/95 px-5 pt-[env(safe-area-inset-top)] max-[374px]:px-3">
          <Link href="/" aria-label="Înapoi la toate camerele" className="-ml-2 flex min-h-11 min-w-0 items-center gap-1 pl-1 pr-1">
            <ChevronLeft size={18} aria-hidden className="shrink-0 text-dim" />
            <span className="truncate font-display text-[18px] font-extrabold uppercase text-foreground max-[389px]:text-[16px]">{d.artist.artist.name}</span>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5 max-[389px]:gap-1">
            <button
              onClick={() => setProfileOpen(true)}
              aria-label={`Profilul tău, ${d.me.balance} puncte`}
              className="flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full pl-0.5 pr-1.5 leading-none hover:bg-raise"
            >
              <Avatar name={d.me.fan.name} size={26} />
              <AnimatedNumber value={d.me.balance} className="font-display text-[16px] font-extrabold text-accent" />
            </button>
            <button aria-label="Top fani" onClick={() => setTopOpen(true)} className={iconBtn}>
              <Trophy size={20} aria-hidden />
            </button>
            <button aria-label="Cum funcționează" onClick={() => setHow(true)} className={`${iconBtn} max-[339px]:hidden`}>
              <Info size={20} aria-hidden />
            </button>
            <button aria-label={unread ? `Alerte, ${unread} necitite` : "Alerte"} onClick={openAlerts} className={`${iconBtn} relative`}>
              <Bell size={20} aria-hidden />
              {unread > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[12px] font-bold leading-[18px] text-black">
                  {unread}
                </span>
              )}
            </button>
          </div>
        </header>

        <motion.main
          key={tab}
          initial={{ opacity: 0, x: dir * 18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.26, ease }}
          className="flex-1 px-5 pt-5 pb-[calc(env(safe-area-inset-bottom)+108px)]"
        >
          {tab === "pass" && <PassTab data={d} slug={slug} act={act} onSeeAll={() => setAllPoints(true)} onHow={() => setHow(true)} />}
          {tab === "room" && <RoomTab data={d} slug={slug} act={act} goPass={() => changeTab("pass")} />}
          {tab === "studio" && <StudioTab data={d} act={act} onHow={() => setHow(true)} />}
          {tab === "rewards" && <RewardsTab data={d} act={act} goPass={() => changeTab("pass")} />}
          {tab === "drops" && <DropsTab data={d} act={act} goPass={() => changeTab("pass")} />}
        </motion.main>

        <nav
          aria-label="Meniu"
          className="fixed inset-x-0 bottom-0 z-40 mx-auto flex w-full max-w-[430px] items-center border-t border-line bg-background px-3 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+10px)] min-[431px]:border-x"
        >
          {/* The open tab is a pink pill with its name; the others are icons only (each keeps its name for screen readers). */}
          {TABS.map(({ id, label, short, Icon }) => {
            const on = tab === id;
            return (
              <motion.button
                key={id}
                layout
                transition={spring}
                onClick={() => changeTab(id)}
                aria-current={on ? "page" : undefined}
                aria-label={label}
                title={label}
                whileTap={{ scale: 0.94 }}
                className={`relative flex h-12 items-center justify-center gap-2 rounded-full transition-colors duration-200 ${
                  on ? "shrink-0 px-4 text-black max-[339px]:px-3.5" : "min-w-11 flex-1 text-foreground hover:text-accent"
                }`}
              >
                {/* one pill that slides to the open tab */}
                {on && <motion.span layoutId="nav-pill" transition={spring} className="absolute inset-0 rounded-full bg-accent" aria-hidden />}
                <motion.span layout="position" className="relative z-10 flex items-center gap-2">
                  <Icon size={23} aria-hidden strokeWidth={on ? 2.3 : 1.9} />
                  {on && (
                    <motion.span
                      initial={{ opacity: 0, x: -4 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.2, ease, delay: 0.06 }}
                      className="whitespace-nowrap text-[13px] font-extrabold uppercase tracking-[.04em] max-[374px]:text-[12px] max-[339px]:hidden"
                    >
                      {short ?? label}
                    </motion.span>
                  )}
                </motion.span>
              </motion.button>
            );
          })}
        </nav>
      </div>

      <Sheet open={alertsOpen} onClose={() => setAlertsOpen(false)} title="Alerte">
        <AlertList alerts={d.extras.alerts} fresh={freshAlerts} />
      </Sheet>
      <Sheet open={allPoints} onClose={() => setAllPoints(false)} title="Toate punctele" full>
        <FullHistory points={d.points} />
      </Sheet>

      <HowItWorks data={d} open={how} onClose={() => setHow(false)} />
      <Sheet open={topOpen} onClose={() => setTopOpen(false)} title="Top fani">
        <div className="overflow-y-auto pb-[env(safe-area-inset-bottom)]">
          <Leaderboard data={d} />
        </div>
      </Sheet>

      <ProfileSheet
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        me={d.me}
        act={act}
        onLogout={async () => {
          await api("/api/auth/logout", "POST", {});
          seen.current = null;
          setTab("pass");
          await reload();
        }}
      />

      {welcome && <Welcome onDone={() => setWelcome(false)} />}
    </ClockOffset.Provider>
  );
}

/** The first seconds of a new fan: the room says hello. */
function Welcome({ onDone }: { onDone: () => void }) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const id = setTimeout(() => done.current(), 3200);
    return () => clearTimeout(id);
  }, []);
  return (
    <button onClick={onDone} aria-label="Închide" className="fan-fade-in fixed inset-0 z-[70] flex items-center justify-center bg-background/95 px-8 text-left">
      <div className="w-full max-w-[360px]">
        <p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.14em] text-accent"><span className="size-1.5 rounded-full bg-accent" aria-hidden /> Ești înăuntru</p>
        <p className="mt-2 font-display text-[40px] font-extrabold leading-[1.02] text-foreground">Bun venit în <span className="text-accent">cameră</span></p>
      </div>
    </button>
  );
}
