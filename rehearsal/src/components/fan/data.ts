import { api, ApiError } from "@/lib/client";
import type { ArtistInfo, Clip, Extras, FanData, Kit, LeaderRow, Me, Msg, PointRec, PollView, QaView, Redemption, RewardsResp, RoomInfo, TierOffer } from "./types";

/** Everything the fan app shows, in one poll. Logged-out and not-yet-joined fans get the landing data only. */
export async function loadFan(slug: string): Promise<FanData> {
  const base = `/api/artists/${slug}`;
  const t0 = Date.now();
  let me: Me | null = null;
  try {
    me = await api<Me>("/api/me");
  } catch (e) {
    if (!(e instanceof ApiError && e.code === "UNAUTHENTICATED")) throw e;
  }
  const [artist, room, tier] = await Promise.all([
    api<ArtistInfo>(base),
    api<RoomInfo>(`${base}/room`),
    api<TierOffer>(`${base}/tier`),
  ]);
  const clockOffset = new Date(room.serverNow).getTime() - (t0 + Date.now()) / 2;
  const member = !!me?.memberships.some((m) => m.artist.slug === slug);
  const empty: FanData = {
    me, member, artist, room, tier, clockOffset,
    kits: [], rewards: { rewards: [] }, clips: [], redemptions: [], points: [], messages: [], leaderboard: [], extras: null, poll: null, qa: null,
  };
  if (!me || !member) return empty;
  const [kits, rewards, clips, redemptions, points, messages, leaderboard, extras, poll, qa] = await Promise.all([
    api<{ kits: Kit[] }>(`${base}/kits`),
    api<RewardsResp>(`${base}/rewards`),
    api<{ clips: Clip[] }>("/api/clips/mine"),
    api<{ redemptions: Redemption[] }>("/api/redemptions/mine"),
    api<{ records: PointRec[] }>("/api/points/mine"),
    api<{ messages: Msg[] }>(`${base}/messages`),
    api<{ leaderboard: LeaderRow[] }>(`${base}/leaderboard`),
    api<Extras>(`${base}/me`),
    api<{ poll: PollView | null }>(`${base}/poll`),
    api<{ qa: QaView | null }>(`${base}/qa`),
  ]);
  return {
    ...empty,
    kits: kits.kits,
    rewards,
    clips: clips.clips,
    redemptions: redemptions.redemptions,
    points: points.records,
    messages: messages.messages,
    leaderboard: leaderboard.leaderboard,
    extras,
    poll: poll.poll,
    qa: qa.qa,
  };
}
