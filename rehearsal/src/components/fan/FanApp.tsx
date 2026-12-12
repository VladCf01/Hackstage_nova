"use client";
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

const TABS: { id: Tab; label: string; Icon: typeof Ticket }[] = [
  { id: "pass", label: "Pass", Icon: Ticket },
  { id: "room", label: "Cameră", Icon: MessagesSquare },
  { id: "studio", label: "Clip Studio", Icon: Clapperboard },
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

  const changeTab = (t: Tab) => {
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
        <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-1 border-b border-line bg-background/95 px-5 pt-[env(safe-area-inset-top)] max-[374px]:px-3">
          <Link href="/" aria-label="Înapoi la toate camerele" className="-ml-2 flex min-h-11 min-w-0 items-center gap-1 pl-1 pr-1">
            <ChevronLeft size={18} aria-hidden className="shrink-0 text-dim" />
            <span className="truncate font-display text-[17px] font-extrabold uppercase tracking-tight text-accent max-[374px]:text-[15px]">{d.artist.artist.name}</span>
          </Link>
          <div className="flex shrink-0 items-center">
            <button
              onClick={() => setProfileOpen(true)}
              aria-label={`Profilul tău, ${d.me.balance} puncte`}
              className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-full pl-0.5 pr-1.5 leading-none hover:bg-raise"
            >
              <Avatar name={d.me.fan.name} size={26} />
              <AnimatedNumber value={d.me.balance} className="font-display text-[15px] font-semibold text-foreground" />
            </button>
            <button aria-label="Top fani" onClick={() => setTopOpen(true)} className="flex h-11 w-10 max-[374px]:w-9 items-center justify-center rounded-full text-accent hover:bg-raise">
              <Trophy size={21} aria-hidden />
            </button>
            <button aria-label="Cum funcționează" onClick={() => setHow(true)} className="flex h-11 w-10 max-[374px]:w-9 max-[339px]:hidden items-center justify-center rounded-full text-foreground hover:bg-raise">
              <Info size={22} aria-hidden />
            </button>
            <button aria-label={unread ? `Alerte, ${unread} necitite` : "Alerte"} onClick={openAlerts} className="relative flex h-11 w-10 max-[374px]:w-9 items-center justify-center rounded-full text-foreground hover:bg-raise">
              <Bell size={22} aria-hidden />
              {unread > 0 && (
                <span className="absolute right-0.5 top-0.5 flex min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[12px] font-bold leading-[18px] text-black">
                  {unread}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 px-5 pt-5 pb-[calc(env(safe-area-inset-bottom)+104px)]">
          {tab === "pass" && <PassTab data={d} slug={slug} act={act} onSeeAll={() => setAllPoints(true)} onHow={() => setHow(true)} />}
          {tab === "room" && <RoomTab data={d} slug={slug} act={act} goPass={() => changeTab("pass")} />}
          {tab === "studio" && <StudioTab data={d} act={act} onHow={() => setHow(true)} />}
          {tab === "rewards" && <RewardsTab data={d} act={act} goPass={() => changeTab("pass")} />}
          {tab === "drops" && <DropsTab data={d} act={act} goPass={() => changeTab("pass")} />}
        </main>

        <nav
          aria-label="Meniu"
          className="fixed inset-x-0 bottom-0 z-40 mx-auto flex w-full max-w-[430px] border-t border-line bg-background pb-[env(safe-area-inset-bottom)] min-[431px]:border-x"
        >
          {TABS.map(({ id, label, Icon }) => {
            const on = tab === id;
            return (
              <button
                key={id}
                onClick={() => changeTab(id)}
                aria-current={on ? "page" : undefined}
                className={`relative flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-[12px] font-semibold transition-colors duration-150 ${on ? "text-accent" : "text-dim hover:text-foreground"}`}
              >
                <span className={`absolute top-0 h-0.5 w-8 rounded-full bg-accent transition-opacity duration-150 ${on ? "opacity-100" : "opacity-0"}`} />
                <Icon size={22} aria-hidden strokeWidth={on ? 2.4 : 1.8} />
                {label}
              </button>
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

      {welcome && <Welcome name={d.artist.artist.name} onDone={() => setWelcome(false)} />}
    </ClockOffset.Provider>
  );
}

/** The first seconds of a new fan: the room says hello. */
function Welcome({ name, onDone }: { name: string; onDone: () => void }) {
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
        <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-dim">Ești înăuntru</p>
        <p className="mt-2 font-display text-[34px] font-extrabold uppercase leading-none text-foreground">Bun venit în camera lui {name}</p>
      </div>
    </button>
  );
}
