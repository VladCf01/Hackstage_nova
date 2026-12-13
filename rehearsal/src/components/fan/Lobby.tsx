"use client";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { api, ApiError, usePoll } from "@/lib/client";
import { ToastProvider, useToast } from "./Toast";
import { btnWhite, TierTag } from "./ui";
import { boostUntilText, errText, multText, num } from "./ro";
import { Avatar, ProfileSheet } from "./ProfileSheet";
import { AccountSteps } from "./AccountSteps";
import { NovaLogo } from "./NovaLogo";
import type { Act, Me } from "./types";

interface LobbyArtist { slug: string; name: string; tagline: string | null; imageUrl: string | null; roomOpen: boolean; fans: number; joined?: boolean; boost?: { multiplier: number; until: string | null } | null }
type LobbyMe = Me;

async function loadLobby() {
  let me: LobbyMe | null = null;
  try {
    me = await api<LobbyMe>("/api/me");
  } catch (e) {
    if (!(e instanceof ApiError && e.code === "UNAUTHENTICATED")) throw e;
  }
  const { artists } = await api<{ artists: LobbyArtist[] }>("/api/artists");
  return { me, artists };
}

export function Lobby() {
  return (
    <ToastProvider>
      <Inner />
    </ToastProvider>
  );
}

function Inner() {
  // Fetch on load; no real polling needed here.
  const { data, error, reload } = usePoll(loadLobby, 3_600_000);
  const toast = useToast();
  const [profileOpen, setProfileOpen] = useState(false);
  // "Cont" on the front page: log in or make an account without entering a room.
  const [accountOpen, setAccountOpen] = useState(false);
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

  if (accountOpen && !data?.me) {
    return (
      <main className="mx-auto flex w-full max-w-[430px] flex-1 flex-col px-6 pt-[calc(env(safe-area-inset-top)+20px)] pb-[calc(env(safe-area-inset-bottom)+24px)]">
        <AccountSteps
          onBack={() => setAccountOpen(false)}
          onDone={async ({ created, name }) => {
            await reload();
            setAccountOpen(false);
            const first = name.split(" ")[0];
            toast(created ? `Gata, ai cont, ${first}.` : `Bine ai revenit, ${first}.`);
          }}
          doneLabel="Îmi fac contul"
          busyLabel="Îți facem contul..."
        />
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-[430px] flex-1 flex-col border-line px-5 pt-[calc(env(safe-area-inset-top)+20px)] pb-[calc(env(safe-area-inset-bottom)+32px)] min-[431px]:border-x">
      <div className="flex min-h-11 items-center justify-between text-[12px] font-semibold uppercase tracking-[.14em] text-dim">
        <span className="normal-case tracking-normal"><NovaLogo size={24} /></span>
        {data?.me ? (
          <button
            onClick={() => setProfileOpen(true)}
            aria-label={`Profilul tău, ${data.me.fan.name}`}
            className="-mr-2 flex min-h-11 items-center gap-2 rounded-full pl-1 pr-2 normal-case tracking-normal hover:bg-raise"
          >
            <Avatar name={data.me.fan.name} />
            <span className="text-[13px]">{data.me.fan.name.split(" ")[0]}</span>
            <span><b className="font-display text-[14px] font-semibold text-foreground">{num(data.me.balance)}</b> pct</span>
          </button>
        ) : data ? (
          <button onClick={() => setAccountOpen(true)} className="flex min-h-10 items-center rounded-full border border-white/45 px-4 text-[13px] font-semibold normal-case tracking-normal text-foreground hover:border-white">Cont</button>
        ) : null}
      </div>

      <h1 className="mt-5 font-display text-[36px] font-extrabold leading-[1.08]">Alege <span className="text-accent">artistul</span></h1>

      {!data ? (
        <p className={`mt-10 font-display text-[15px] font-semibold uppercase tracking-wide ${error ? "text-red-300" : "text-dim fan-pulse"}`}>
          {error ? "Nu ne putem conecta" : "Se încarcă"}
        </p>
      ) : (
        <div className="fan-fade-in mt-7 grid grid-cols-2 gap-3">
          {data.artists.map((a, i) => (
            <Tile key={a.slug} a={a} i={i} featured={i === 0} />
          ))}
        </div>
      )}

      {data?.me && (
        <ProfileSheet
          open={profileOpen}
          onClose={() => setProfileOpen(false)}
          me={data.me}
          act={act}
          onLogout={async () => {
            await api("/api/auth/logout", "POST", {});
            await reload();
            toast("Ai ieșit din cont.");
          }}
        />
      )}
    </main>
  );
}

/** Short mark for the placeholder: whole name when it is short, else initials. */
function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\s&]/gu, "").split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].length <= 4 ? parts[0] : parts[0].slice(0, 2);
  return parts.map((p) => (p === "&" ? "&" : p[0])).join("");
}

interface Look { bg: string; fg: string; align: "left" | "center" | "right"; top: "top" | "mid" }
// Eight restrained treatments, all from the palette: tone of tile, tone of type, alignment, height.
const LOOKS: Look[] = [
  { bg: "bg-panel", fg: "#ff9fd0", align: "left", top: "top" },
  { bg: "bg-raise", fg: "#ffffff", align: "center", top: "mid" },
  { bg: "bg-panel", fg: "#a3a3a3", align: "right", top: "top" },
  { bg: "bg-black", fg: "#ff9fd0", align: "left", top: "mid" },
  { bg: "bg-panel", fg: "#2e2e2e", align: "right", top: "mid" },
  { bg: "bg-black", fg: "#ffffff", align: "center", top: "top" },
  { bg: "bg-raise", fg: "#3a3a3a", align: "left", top: "top" },
  { bg: "bg-panel", fg: "#ffffff", align: "center", top: "mid" },
];

function Placeholder({ name, i, featured }: { name: string; i: number; featured: boolean }) {
  const look = LOOKS[i % LOOKS.length];
  const text = initials(name);
  const size = featured ? "text-[80px]" : text.length > 2 ? "text-[44px]" : "text-[72px]";
  const style: CSSProperties = { color: look.fg };
  const align = look.align === "left" ? "text-left" : look.align === "right" ? "text-right" : "text-center";
  return (
    <div aria-hidden className={`absolute inset-0 overflow-hidden px-3 ${look.bg} ${look.top === "mid" ? "pt-[30%]" : "pt-9"}`}>
      <span className={`block font-display font-extrabold uppercase leading-[.9] tracking-tight ${size} ${align}`} style={style}>{text}</span>
    </div>
  );
}

function Tile({ a, i, featured }: { a: LobbyArtist; i: number; featured: boolean }) {
  const toast = useToast();
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // A broken image can fail before React hydrates; check once on mount.
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setTimeout(() => setFailed(true), 0);
  }, []);

  const open = a.roomOpen;
  const body = (
    <>
      {!failed && a.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={img} src={a.imageUrl} alt="" onError={() => setFailed(true)} className="absolute inset-0 size-full object-cover" />
      ) : (
        <Placeholder name={a.name} i={i} featured={featured} />
      )}
      {a.boost && (
        <span className={`absolute left-2 top-2 rounded-full bg-accent font-bold text-black ${featured ? "px-3 py-1 text-[13px]" : "px-2 py-0.5 text-[11px]"}`}>
          Puncte {multText(a.boost.multiplier)}{featured && a.boost.until ? ` · ${boostUntilText(a.boost.until)}` : ""}
        </span>
      )}
      <div className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/85 to-transparent ${featured ? "px-4 pb-4 pt-14" : "px-3 pb-3 pt-10"}`}>
        <p className={`font-display font-extrabold uppercase leading-[1.05] tracking-tight text-foreground [overflow-wrap:anywhere] ${featured ? "text-[34px]" : "text-[15px]"}`}>{a.name}</p>
        {a.tagline && <p className={`mt-1 text-dim ${featured ? "text-[15px]" : "text-[13px]"}`}>{a.tagline}</p>}
        {open ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="flex items-center gap-2 text-[13px] text-dim">
              <span className="fan-pulse inline-block size-2 rounded-full bg-accent" />
              <span><b className="font-display text-[14px] font-semibold text-foreground">{num(a.fans)}</b> fani înăuntru</span>
            </span>
          </div>
        ) : null}
        {open && (
          <span className={`mt-3 w-full ${featured ? btnWhite : "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-4 text-[14px] font-bold text-black"}`}>
            Intră la artist <ArrowRight size={18} aria-hidden />
          </span>
        )}
      </div>
    </>
  );

  const base = `relative block overflow-hidden rounded-3xl border border-white/70 bg-panel aspect-[4/5] ${featured ? "col-span-2" : ""}`;
  if (open) {
    return (
      <Link href={`/${a.slug}`} aria-label={`Intră la ${a.name}`} className={`${base} transition-[transform,border-color] duration-150 hover:border-accent active:scale-[.99]`}>
        {body}
      </Link>
    );
  }
  return (
    <div aria-disabled="true" onClick={() => toast("Artistul vine în curând")} className={`${base} cursor-default`}>
      <div className="absolute inset-0 opacity-50">{body}</div>
      <div className="absolute right-2 top-2 rounded-full bg-black">
        <TierTag>În curând</TierTag>
      </div>
    </div>
  );
}
