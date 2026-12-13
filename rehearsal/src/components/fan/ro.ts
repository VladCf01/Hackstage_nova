import { ApiError } from "@/lib/client";

/** 4.000, 12.500. Dot as thousands separator, comma for decimals. */
export function num(n: number | null | undefined): string {
  const v = n ?? 0;
  const [i, d] = String(Math.abs(v)).split(".");
  const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return (v < 0 ? "-" : "") + g + (d ? "," + d : "");
}
export const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + num(Math.abs(n));

const dateFmt = new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "long" });
const dayYearFmt = new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "short", year: "numeric" });
const shortDayFmt = new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "short" });
const monthYearFmt = new Intl.DateTimeFormat("ro-RO", { month: "long", year: "numeric" });
export const monthYear = (d: string | Date) => monthYearFmt.format(new Date(d));
/** "2026-09-19" (a calendar date, no time zone) -> "19 sept. 2026" */
export const calendarDay = (iso: string) => dayYearFmt.format(new Date(`${iso}T12:00:00`));
/** 1 lună, 3 luni, 25 de luni */
export const monthsText = (n: number) => (n === 1 ? "1 lună" : `${n} ${n >= 20 && n % 100 >= 20 || n % 100 === 0 ? "de " : ""}luni`);
/** "2027-03-14" (a calendar date) -> "14 mar." */
export const shortDay = (iso: string) => shortDayFmt.format(new Date(`${iso.slice(0, 10)}T12:00:00`));
export const dateTime = (d: string | Date) => dateFmt.format(new Date(d));
export const dayOnly = (d: string | Date) => dayFmt.format(new Date(d));
export const dayYear = (d: string | Date) => dayYearFmt.format(new Date(d));

export const REASONS: Record<string, string> = {
  clip_bonus: "Clip peste 1.000 de vizualizări",
  views: "Vizualizări la clip",
  redeem: "Recompensă luată",
};
export const reasonLabel = (r: string) => REASONS[r] ?? r;
/** Short phrase for toasts, lowercase. */
export const REASON_TOAST: Record<string, string> = {
  clip_bonus: "clip peste 1.000 de vizualizări",
  views: "vizualizări",
};

const ERRORS: Record<string, string> = {
  UNAUTHENTICATED: "Intră mai întâi în cont.",
  INVALID_CODE: "Cod greșit. Încearcă din nou.",
  NOT_MEMBER: "Intră mai întâi la artist.",
  NOT_FOUND: "Nu am găsit ce cauți.",
  TICKET_NOT_FOUND: "Nu găsim codul ăsta. Verifică biletul.",
  NO_PARTY: "Acum nu e niciun listening party.",
  BAD_REQUEST: "Lipsește ceva. Verifică și încearcă din nou.",
  KIT_NOT_APPROVED: "Kitul ăsta nu mai e disponibil.",
  POOL_CLOSED: "Bugetul de puncte s-a terminat. Nu mai primim clipuri noi.",
  DUPLICATE_POST: "Linkul ăsta a fost deja trimis.",
  TIER_ONLY: "Asta e doar pentru membri.",
  OUT_OF_STOCK: "Recompensa s-a epuizat.",
  LIMIT_REACHED: "Ai luat-o deja.",
  NOT_ENOUGH_POINTS: "Nu ai destule puncte pentru asta.",
  POLL_CLOSED: "Sondajul s-a închis.",
  QA_NOT_LIVE: "Q&A-ul nu mai e live.",
  PRESALE_NOT_OPEN: "Pre-sale-ul nu s-a deschis încă.",
  OWN_QUESTION: "Nu poți vota propria întrebare.",
  BAD_URL: "Folosește un link de TikTok, Instagram sau YouTube Shorts.",
  CODE_INVALID: "Codul nu mai e valid. Ia unul nou și postează din nou.",
  ACCOUNT_NOT_CONNECTED: "Conectează mai întâi contul.",
  ACCOUNT_MISMATCH: "Postarea nu e pe contul pe care l-ai conectat.",
  BAD_RANGE: "Alege între 7 și 60 de secunde din material (75 la videoclip, 90 la podcast și concert).",
  BAD_HANDLE: "Handle: 2–30 de caractere, litere mici, cifre, . și _",
  INTERNAL: "Ceva n-a mers de partea noastră. Mai încearcă.",
};
export function errText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === "MAX_CLIPS_PER_KIT") return "Ai atins limita de clipuri aprobate pentru kitul ăsta.";
    return ERRORS[e.code] ?? "Ceva n-a mers. Mai încearcă.";
  }
  return "Nu ne putem conecta. Verifică netul și încearcă din nou.";
}
export const PLATFORMS: Record<string, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube" };
/** 75 -> "1:15" */
/** 2:14, or 1:00:03 for videos of an hour and more. */
export const mmss = (s: number) => {
  const t = Math.floor(Math.max(0, s)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), ss = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};
export const platformLabel = (p: string) => PLATFORMS[p] ?? p;

/** "×2" / "×1,5": the Global team's points bonus as fans read it. */
export function multText(m: number): string {
  return `×${String(Math.round(m * 100) / 100).replace(".", ",")}`;
}

/** "până pe 31 dec." for a bonus end, "" when it has none. */
export function boostUntilText(until: string | null): string {
  if (!until) return "";
  return `până pe ${new Date(until).toLocaleDateString("ro-RO", { day: "numeric", month: "short" })}`;
}
