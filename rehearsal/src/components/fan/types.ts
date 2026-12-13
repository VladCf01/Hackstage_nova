export interface Membership {
  artist: { id: number; slug: string; name: string };
  joinedAt: string;
  balance: number;
  pending: number;
}
export interface ActiveTier { id: number; artist_id: number; artist_slug: string; route: string; starts_at: string; ends_at: string }
export interface Ticket { code: string; event_name: string; artist_id: number; claimed_at: string; event_date: string | null }
export interface AlertItem { id: number; drop_id: number | null; body: string; read?: boolean; created_at: string }
export interface Me {
  fan: { id: number; name: string; city: string | null; age: number | null };
  balance: number;
  pending: number;
  memberships: Membership[];
  activeTiers: ActiveTier[];
  tickets: Ticket[];
  unreadAlerts: AlertItem[];
  accounts?: Account[];
}
export type PlatformId = "tiktok" | "instagram" | "youtube";
export interface Account { platform: PlatformId; handle: string; connected_at: string; mocked: boolean }
export interface Drop { id: number; type: "release" | "tour" | "merch"; title: string; goes_live_at: string; presale_at: string | null }
export interface Party { id: number; song_id: number; starts_at: string; song_title: string; song_length_s: number }
export interface Pool { id: number; name: string; sponsor_name: string | null; status: "open" | "closed"; budget_points: number; issued_points: number; points_left: number }
export interface ArtistInfo {
  artist: { id: number; slug: string; name: string };
  roomOpen?: boolean;
  song: { id: number; title: string } | null;
  pool: Pool | null;
  nextParty: Party | null;
  drops: Drop[];
}
export interface TierOffer { priceLei: number; months: number; mocked?: boolean }
export interface Moment {
  id: number; kit_id: number; start_s: number; end_s: number; label: string; lyric: string | null; sort: number;
  /** from the moment picker: chorus | intro | loop | verse | hype | exclusive | outro | quote | story | reaction */
  kind?: string | null; why?: string | null; score?: number | null;
  /** approved framing: track | crop | blur */
  layout?: string | null;
}
export type KitKind = "concert" | "studio" | "bts" | "song" | "podcast";
export interface Kit {
  id: number; title: string; video_url: string; poster_url: string | null; kind: KitKind; duration_s: number | null;
  orientation: "landscape" | "portrait"; sound_url: string | null; hashtag: string | null;
  caption_options: string[]; lyric_options: string[]; moments: Moment[];
  /** base URL of the precomputed ai-clipper assets (<assets>.words.json, .reframe.json); null = none */
  assets?: string | null;
}
export type RewardKind =
  | "room_month" | "early_listen" | "shop_credit" | "day_pass" | "signed" | "ticket" | "experience" | "access" | "upgrade" | "merch"
  | "item" | "shop_code"; // the last two only exist in older databases
export interface Reward {
  id: number; title: string; description: string | null; cost_points: number; kind: RewardKind; stock_total: number | null; stock_left: number | null;
  tier_only: boolean; sponsor_name: string | null; affordable?: boolean; locked?: boolean; available?: boolean;
  shelf: "label" | "artist" | "show" | "top"; face_lei: number; drop_id: number | null; drop_title: string | null;
  /** "2027-03-14" */
  event_date: string | null; venue: string | null; per_fan_limit: number | null;
  redeemedByMe?: number; limitReached?: boolean;
}
export interface RewardsResp { balance?: number; hasTier?: boolean; rewards: Reward[] }
export interface Clip {
  id: number; kit_id: number; kit_title: string; caption: string | null; lyric_line: string | null; platform: string;
  start_s: number | null; end_s: number | null; moment_id: number | null; overlay_text: string | null; lyrics_on: boolean;
  caption_style?: string | null;
  caption_code: string | null; code_status: "pending" | "found" | "missing"; account_handle: string | null;
  post_url: string; status: "submitted" | "approved" | "rejected"; submitted_at: string; reviewed_at: string | null;
  latest_views: number | null; points_pending: number; points_confirmed: number;
  /** the artist's points bonus when the clip was sent (1 = none) */
  views_multiplier?: number;
}
export interface Redemption { id: number; code: string; status: string; points_spent: number; created_at: string; reward_title: string; kind?: RewardKind }
export interface PointRec {
  id: number; delta: number; base_points: number; multiplier: number; reason: string; status: "pending" | "confirmed" | "reversed";
  release_stage: number | null; clip_id: number | null; created_at: string;
}
export type MsgKind = "text" | "voice" | "video" | "photo";
export interface Msg {
  id: number; authorType: "fan" | "artist"; author: string | null; body: string | null; locked: boolean; tierOnly: boolean; createdAt: string;
  kind: MsgKind; mediaUrl: string | null; durationS: number | null;
}
export interface PollView {
  id: number; question: string; options: string[]; membersOnly: boolean; closesAt: string; closed: boolean;
  /** a follower who may not see results or vote */
  locked: boolean;
  myVote: number | null; counts: number[] | null; total: number | null;
}
export interface QaQuestion {
  id: number; body: string; asker: string; votes: number; voted: boolean; mine: boolean;
  answer: string | null; answeredAt: string | null; createdAt: string;
}
export interface QaView {
  id: number; title: string; startsAt: string; endsAt: string; live: boolean; questionCount: number;
  locked: boolean; questions: QaQuestion[];
}
export interface LeaderRow { rank: number; fanId: number; name: string; city: string | null; points: number }
export interface RoomInfo {
  serverNow: string;
  fanCount: number;
  rules: { action: string; points: number }[];
  bands: { from_views: number; to_views: number | null; points_per_1000: number }[];
  clipMinViews: number;
  releaseStages: number[];
  partyFans: { partyId: number; joined: number } | null;
  /** the Global team's points bonus on this artist (view points of clips sent while it lasts); null when off */
  boost: { multiplier: number; until: string | null } | null;
}
export interface Extras {
  rank: number | null; confirmedEarned: number; notifyDropIds: number[]; partyJoined: boolean; alerts: AlertItem[];
  /** the member card; null for a fan who never held a tier */
  memberNumber: number | null; memberSince: string | null; memberMonths: number | null;
  tickets: Ticket[];
}

export interface FanData {
  me: Me | null;
  member: boolean;
  artist: ArtistInfo;
  room: RoomInfo;
  tier: TierOffer;
  // member only
  kits: Kit[];
  rewards: RewardsResp;
  clips: Clip[];
  redemptions: Redemption[];
  points: PointRec[];
  messages: Msg[];
  leaderboard: LeaderRow[];
  extras: Extras | null;
  poll: PollView | null;
  qa: QaView | null;
  /** server minus device clock, ms */
  clockOffset: number;
}

export type Tab = "pass" | "room" | "studio" | "rewards" | "drops";
export type Act = <T>(fn: () => Promise<T>) => Promise<T | undefined>;
