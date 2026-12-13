-- Superurzi rehearsal schema. Plain Postgres (also valid on a normal server).

create table artists (
  id serial primary key,
  slug text not null unique,
  name text not null,
  tagline text,
  image_url text,
  room_open boolean not null default false,
  -- points bonus set by the Global team: view points of clips SUBMITTED while it is active are multiplied
  points_multiplier double precision not null default 1 check (points_multiplier >= 1 and points_multiplier <= 5),
  boost_until timestamptz -- null = until the team turns it off
);

create table songs (
  id serial primary key,
  artist_id int not null references artists(id),
  title text not null,
  hook_start_s int not null default 0,
  length_s integer                    -- song length in seconds (the party screen's clock)
);

create table fans (
  id serial primary key,
  phone text not null unique,
  name text not null,
  city text,
  age int,
  tiktok_handle text,
  is_seed boolean not null default false,
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now()
);

create table memberships (
  fan_id int not null references fans(id),
  artist_id int not null references artists(id),
  joined_at timestamptz not null default now(),
  primary key (fan_id, artist_id)
);

-- Rules and tunables: every rate, price, cap and threshold lives here.
create table earning_rules (action text primary key, points int not null, note text);
create table view_bands (
  from_views int primary key,
  to_views int,                       -- null = open ended
  points_per_1000 int not null
);
create table settings (key text primary key, value text not null);

create table pools (
  id serial primary key,
  artist_id int not null references artists(id),
  name text not null,
  sponsor_name text,
  budget_points int not null,
  issued_points int not null default 0,
  status text not null default 'open' check (status in ('open','closed'))
);

create table kits (
  id serial primary key,
  artist_id int not null references artists(id),
  song_id int not null references songs(id),
  title text not null,
  hook_label text not null,
  video_url text not null,
  caption_options jsonb not null default '[]',
  lyric_options jsonb not null default '[]',
  status text not null default 'pending' check (status in ('pending','approved','rejected','processing','failed')),
  -- source material the artist uploads (rev 5)
  kind text not null default 'song' check (kind in ('concert','studio','bts','song','podcast')),
  -- base URL of the precomputed assets (ai-clipper): <assets>.words.json, .reframe.json, .energy.json
  assets text,
  duration_s int,
  orientation text not null default 'landscape' check (orientation in ('landscape','portrait')),
  sound_url text,
  -- word timings for styled captions: [[word, start_s, end_s], ...] on the source timeline (from ai-clipper / Whisper)
  caption_words jsonb not null default '[]',
  hashtag text,
  poster_url text
);

create table kit_moments (
  id serial primary key,
  kit_id int not null references kits(id),
  start_s numeric not null,
  end_s numeric not null,
  label text not null,
  lyric text,
  sort int not null default 0,
  -- what the picker found (chorus, hype, quote, story...), why it picked it, and how good it is (0-1)
  kind text,
  why text,
  score real,
  -- framing the clip was approved with: track (follow faces), crop (centre), blur (full frame over blur)
  layout text
);

create table clips (
  id serial primary key,
  caption_style text, -- styled-captions id the fan chose (components/fan/captions.ts), null = none
  kit_id int not null references kits(id),
  fan_id int not null references fans(id),
  artist_id int not null references artists(id),
  pool_id int references pools(id),
  caption text,
  lyric_line text,
  platform text not null default 'tiktok',
  post_url text not null unique,
  disclosed boolean not null default false,
  status text not null default 'submitted' check (status in ('submitted','approved','rejected')),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  -- the range the fan cut, and the proof the post is theirs (rev 5)
  start_s numeric,
  end_s numeric,
  moment_id int references kit_moments(id),
  overlay_text text,
  lyrics_on boolean not null default false,
  caption_code text unique,
  code_status text not null default 'pending' check (code_status in ('pending','found','missing')),
  code_checked_mocked boolean not null default false,
  account_handle text,
  sim_days numeric not null default 0,
  sim_potential int, -- demo: staff-chosen eventual views; null = derived from the clip id
  views_multiplier double precision not null default 1 -- the artist's points bonus when the clip was submitted
);

create table caption_codes (
  code text primary key,
  fan_id int not null references fans(id),
  kit_id int not null references kits(id),
  created_at timestamptz not null default now(),
  clip_id int references clips(id)
);

create table fan_accounts (
  id serial primary key,
  fan_id int not null references fans(id),
  platform text not null check (platform in ('tiktok','instagram','youtube')),
  handle text not null,
  connected_at timestamptz not null default now(),
  mocked boolean not null default true,
  unique (fan_id, platform)
);

create table points_records (
  id serial primary key,
  fan_id int not null references fans(id),
  artist_id int not null references artists(id),
  delta int not null,                  -- signed; what the balance sums
  base_points int not null default 0,  -- what was granted (0 for spends); equals delta for earnings
  multiplier double precision not null default 1,
  reason text not null,
  ref_type text,
  ref_id int,
  clip_id int references clips(id),
  pool_id int references pools(id),
  status text not null check (status in ('pending','confirmed','reversed')),
  release_stage int,
  idem_key text not null unique,
  mocked boolean not null default false,
  created_at timestamptz not null default now()
);
create index points_records_fan on points_records (fan_id, artist_id, status);
create index points_records_clip on points_records (clip_id);

create table view_readings (
  id serial primary key,
  clip_id int not null references clips(id),
  total_views int not null,
  source text not null default 'staff',
  mocked boolean not null default true,
  read_at timestamptz not null default now()
);

create table rewards (
  id serial primary key,
  artist_id int not null references artists(id),
  title text not null,
  description text,
  cost_points int not null,
  stock_total int,                    -- null = unlimited (stock_left is then null too)
  stock_left int,
  tier_only boolean not null default false,
  sponsor_name text,
  -- room_month | early_listen | shop_credit | day_pass | signed | ticket | experience | access | upgrade | merch
  -- (older databases may still hold 'item' / 'shop_code'; no check constraint on purpose)
  kind text not null default 'item',
  shelf text not null default 'label',   -- label | artist | show | top
  face_lei int not null default 0,       -- shelf value of one unit, in lei
  cost_low_lei int not null default 0,   -- estimated real cost of one unit to the label (range)
  cost_high_lei int not null default 0,
  cost_note text,
  event_date date,
  venue text,
  per_fan_limit int                      -- null = no limit
  -- drop_id is added right after the drops table below (drops is created later)
);

create table redemptions (
  id serial primary key,
  fan_id int not null references fans(id),
  reward_id int not null references rewards(id),
  points_spent int not null,
  code text not null,
  status text not null default 'issued',
  created_at timestamptz not null default now()
);

create table tiers_held (
  id serial primary key,
  fan_id int not null references fans(id),
  artist_id int not null references artists(id),
  route text not null check (route in ('paid','earned','reward')),
  starts_at timestamptz not null,
  ends_at timestamptz not null
);

create table payments (
  id serial primary key,
  fan_id int not null references fans(id),
  artist_id int not null references artists(id),
  amount_lei int not null,
  provider_ref text,
  status text not null default 'paid',
  mocked boolean not null default true,
  created_at timestamptz not null default now()
);

create table messages (
  id serial primary key,
  artist_id int not null references artists(id),
  fan_id int references fans(id),
  author_type text not null check (author_type in ('fan','artist')),
  body text not null,
  tier_only boolean not null default false,
  kind text not null default 'text' check (kind in ('text','voice','video','photo')),
  media_url text,
  duration_s int,
  created_at timestamptz not null default now()
);

create table listening_parties (
  id serial primary key,
  artist_id int not null references artists(id),
  song_id int not null references songs(id),
  starts_at timestamptz not null
);

-- One row per fan per listening party; joining awards no points.
create table party_joins (
  party_id int not null references listening_parties(id),
  fan_id int not null references fans(id),
  joined_at timestamptz not null default now(),
  primary key (party_id, fan_id)
);

create table drops (
  id serial primary key,
  artist_id int not null references artists(id),
  type text not null check (type in ('release','tour','merch')),
  title text not null,
  goes_live_at timestamptz not null,
  presale_at timestamptz                -- members-only pre-sale opens here (null = no pre-sale)
);
alter table rewards add column drop_id int references drops(id);

create table notify_requests (
  drop_id int not null references drops(id),
  fan_id int not null references fans(id),
  unique (drop_id, fan_id)
);

create table alerts (
  id serial primary key,
  fan_id int not null references fans(id),
  drop_id int references drops(id),
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now(),
  unique (drop_id, fan_id)
);

-- One row per event: a short code such as BP26 that everyone who was there types in.
create table tickets (
  code text primary key,
  event_name text not null,
  artist_id int not null references artists(id),
  event_date date
);

-- A fan's stamp: each fan claims an event code once.
create table ticket_claims (
  code text not null references tickets(code),
  fan_id int not null references fans(id),
  claimed_at timestamptz not null default now(),
  primary key (code, fan_id)
);

-- One pre-sale code per member per drop, made on first reveal.
create table presale_codes (
  drop_id int not null references drops(id),
  fan_id int not null references fans(id),
  code text not null unique,
  created_at timestamptz not null default now(),
  primary key (drop_id, fan_id)
);

create table polls (
  id serial primary key,
  artist_id int not null references artists(id),
  question text not null,
  options jsonb not null,               -- array of 2-4 strings
  members_only boolean not null default true,
  created_at timestamptz not null default now(),
  closes_at timestamptz not null
);

-- One vote per fan per poll, final.
create table poll_votes (
  poll_id int not null references polls(id),
  fan_id int not null references fans(id),
  option_index int not null,
  created_at timestamptz not null default now(),
  primary key (poll_id, fan_id)
);

create table qa_sessions (
  id serial primary key,
  artist_id int not null references artists(id),
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null
);

create table qa_questions (
  id serial primary key,
  session_id int not null references qa_sessions(id),
  fan_id int not null references fans(id),
  body text not null,
  answer text,
  answered_at timestamptz,
  created_at timestamptz not null default now()
);

create table qa_votes (
  question_id int not null references qa_questions(id),
  fan_id int not null references fans(id),
  primary key (question_id, fan_id)
);

-- Material ingest (label zone): one row per processing run of a kit's source video
create table ingest_jobs (
  id serial primary key,
  kit_id int not null references kits(id),
  source_type text not null check (source_type in ('upload','url')),
  source text,
  status text not null default 'queued' check (status in ('uploading','queued','running','done','failed')),
  step text,
  pct real,
  message text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
