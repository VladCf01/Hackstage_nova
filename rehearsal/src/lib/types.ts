export interface PointsRecord {
  id: number;
  fan_id: number;
  artist_id: number;
  delta: number;
  base_points: number;
  multiplier: number;
  reason: string;
  ref_type: string | null;
  ref_id: number | null;
  clip_id: number | null;
  pool_id: number | null;
  status: "pending" | "confirmed" | "reversed";
  release_stage: number | null;
  idem_key: string;
  mocked: boolean;
  created_at: Date;
}

export interface Fan {
  id: number;
  phone: string;
  name: string;
  city: string | null;
  age: number | null;
  tiktok_handle: string | null;
  is_seed: boolean;
}

export interface Artist {
  id: number;
  slug: string;
  name: string;
  tagline: string | null;
  image_url: string | null;
  room_open: boolean;
}
