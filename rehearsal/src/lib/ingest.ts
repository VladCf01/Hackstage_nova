import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import type { Db } from "@/db";
import { getDb } from "@/db";
import { AppError } from "./errors";
import { aiMomentsForKit } from "./aiMoments";
import { looksLikeSong } from "./kindGuess";

/**
 * Material ingest for the label team: a video arrives (upload or link), and the ai-clipper pipeline prepares it in the
 * background (ai-clipper/pipeline/ingest.py: 1080p MP4, Whisper words, loudness, face-tracked framing, poster), then
 * Claude picks the moments (aiMoments). The kit stays 'processing' until then and lands in 'pending' for the team to
 * review and publish. Local only: it runs python3 + ffmpeg + mlx_whisper on this machine, one job at a time.
 */

export const KIT_KINDS_INGEST = ["song", "podcast", "concert"] as const;
const PIPELINE = () => path.join(process.cwd(), "..", "ai-clipper", "pipeline", "ingest.py");
const MATERIAL = () => path.join(process.cwd(), "public", "material");

export interface Job {
  id: number; kit_id: number; source_type: "upload" | "url"; source: string | null; status: string;
  step: string | null; pct: number | null; message: string | null; error: string | null; created_at: string; updated_at: string;
}

const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "video";

/** Creates the kit (status 'processing') and its job. Links start right away; uploads wait for the file. */
export async function createIngest(db: Db, i: { artistId: number; title: string; kind: string; url?: string | null }) {
  const title = i.title.trim();
  if (!title) throw new AppError("BAD_REQUEST", "title is required");
  if (!(KIT_KINDS_INGEST as readonly string[]).includes(i.kind)) throw new AppError("BAD_REQUEST", "kind must be song, podcast or concert");
  const url = i.url?.trim() || null;
  if (url && !/^https?:\/\//i.test(url)) throw new AppError("BAD_URL", "The link must start with http(s)://");
  const song = await db.one<{ id: number }>("select id from songs where artist_id=$1 order by id limit 1", [i.artistId]);
  if (!song) throw new AppError("BAD_REQUEST", "The artist has no song to attach the material to");
  const name = `${slugify(title)}-${Date.now().toString(36).slice(-5)}`;
  const kit = await db.one<{ id: number }>(
    `insert into kits (artist_id, song_id, title, hook_label, video_url, status, kind, orientation, hashtag, poster_url, assets)
     values ($1,$2,$3,$3,$4,'processing',$5,'landscape','#AntoniaLevitate',$6,$7) returning id`,
    [i.artistId, song.id, title, `/material/${name}-1080.mp4`, i.kind, `/material/${name}.jpg`, `/material/${name}`],
  );
  const job = await db.one<Job>(
    "insert into ingest_jobs (kit_id, source_type, source, status, step) values ($1,$2,$3,$4,$5) returning *",
    [kit!.id, url ? "url" : "upload", url, url ? "queued" : "uploading", url ? "queued" : "upload"],
  );
  if (url) kick();
  return { kitId: kit!.id, job: job! };
}

/** Streams an uploaded file next to the material, then queues the job. */
export async function receiveUpload(db: Db, kitId: number, body: ReadableStream<Uint8Array> | null, filename: string) {
  const job = await db.one<Job>("select * from ingest_jobs where kit_id=$1 order by id desc limit 1", [kitId]);
  const kit = await db.one<{ assets: string }>("select assets from kits where id=$1", [kitId]);
  if (!job || !kit) throw new AppError("NOT_FOUND", "Material not found", 404);
  if (job.status !== "uploading") throw new AppError("BAD_STATE", "This material is not waiting for a file");
  if (!body) throw new AppError("BAD_REQUEST", "No file");
  const ext = (path.extname(filename).toLowerCase().replace(/[^.a-z0-9]/g, "") || ".mp4").slice(0, 6);
  const dest = path.join(MATERIAL(), `${path.basename(kit.assets)}.upload${ext}`);
  const { Readable } = await import("node:stream");
  const { pipeline } = await import("node:stream/promises");
  await pipeline(Readable.fromWeb(body as never), fs.createWriteStream(dest));
  const size = fs.statSync(dest).size;
  if (size < 10_000) { fs.rmSync(dest, { force: true }); throw new AppError("BAD_FILE", "The file is empty or not a video"); }
  await db.query("update ingest_jobs set source=$2, status='queued', step='queued', message=$3, updated_at=now() where id=$1",
    [job.id, dest, `${(size / 1e6).toFixed(0)} MB primiți`]);
  kick();
  return { ok: true, bytes: size };
}

/** Puts a failed job back in the queue (same source). */
export async function retryIngest(db: Db, kitId: number) {
  const job = await db.one<Job>("select * from ingest_jobs where kit_id=$1 order by id desc limit 1", [kitId]);
  if (!job) throw new AppError("NOT_FOUND", "Material not found", 404);
  if (!job.source) throw new AppError("BAD_STATE", "Upload the file again");
  await db.query("update ingest_jobs set status='queued', step='queued', pct=null, error=null, updated_at=now() where id=$1", [job.id]);
  await db.query("update kits set status='processing' where id=$1", [kitId]);
  kick();
  return { ok: true };
}

export async function listIngest(db: Db, artistId: number) {
  return db.query<Job & { title: string; kind: string; kit_status: string; duration_s: number | null; poster_url: string | null }>(
    `select j.*, k.title, k.kind, k.status as kit_status, k.duration_s, k.poster_url
       from ingest_jobs j join kits k on k.id=j.kit_id
      where k.artist_id=$1 and j.id in (select max(id) from ingest_jobs group by kit_id)
      order by j.id desc`, [artistId]);
}

/* ------------------------------------------------------------------ the worker (one job at a time, in this process) */

const g = globalThis as unknown as { __ingestBusy?: boolean; __ingestBooted?: boolean };

/** Starts the next queued job if nothing is running. Safe to call often. */
export function kick() {
  if (g.__ingestBusy) return;
  g.__ingestBusy = true;
  void runQueue().finally(() => { g.__ingestBusy = false; });
}

async function runQueue() {
  const db = await getDb();
  if (!g.__ingestBooted) {
    g.__ingestBooted = true; // a job left 'running' by a restarted server starts over
    await db.query("update ingest_jobs set status='queued', step='queued' where status='running'");
  }
  for (;;) {
    const job = await db.one<Job>("select * from ingest_jobs where status='queued' order by id limit 1");
    if (!job) return;
    await runJob(db, job).catch(async (e: Error) => {
      await db.query("update ingest_jobs set status='failed', error=$2, updated_at=now() where id=$1", [job.id, e.message.slice(0, 500)]);
      await db.query("update kits set status='failed' where id=$1", [job.kit_id]);
    });
  }
}

async function runJob(db: Db, job: Job) {
  const kit = await db.one<{ id: number; assets: string }>("select id, assets from kits where id=$1", [job.kit_id]);
  if (!kit) throw new Error("kit is gone");
  await db.query("update ingest_jobs set status='running', step='download', pct=0, error=null, updated_at=now() where id=$1", [job.id]);
  const name = path.basename(kit.assets);
  const args = [PIPELINE(), "--name", name, "--out-dir", MATERIAL(), ...(job.source_type === "url" ? ["--url", job.source!] : ["--file", job.source!])];
  const child = spawn("python3", args, { cwd: path.dirname(PIPELINE()), env: process.env });
  let done: { duration: number; width: number; height: number } | null = null;
  let error: string | null = null;
  let lastWrite = 0;
  let lastStep = "";
  const rl = readline.createInterface({ input: child.stdout });
  rl.on("line", (line) => {
    let d: { step: string; pct: number | null; msg: string | null; duration?: number; width?: number; height?: number };
    try { d = JSON.parse(line); } catch { return; }
    if (d.step === "done") { done = { duration: d.duration!, width: d.width!, height: d.height! }; return; }
    if (d.step === "error") { error = d.msg ?? "pipeline error"; return; }
    const now = Date.now();
    if (now - lastWrite < 700 && !d.msg && d.step === lastStep) return; // throttle progress writes, never a step change
    lastWrite = now;
    lastStep = d.step;
    void db.query("update ingest_jobs set step=$2, pct=$3, message=coalesce($4, message), updated_at=now() where id=$1",
      [job.id, d.step, d.pct, d.msg]);
  });
  let stderrTail = "";
  child.stderr.on("data", (b: Buffer) => { stderrTail = (stderrTail + b.toString()).slice(-600); });
  const code: number = await new Promise((res) => child.on("close", res));
  if (code !== 0 || !done) throw new Error(error ?? `pipeline exited ${code}: ${stderrTail.slice(-300)}`);
  const d = done as { duration: number; width: number; height: number };

  await db.query("update kits set duration_s=$2, orientation=$3 where id=$1",
    [kit.id, Math.round(d.duration), d.height > d.width ? "portrait" : "landscape"]);

  // sent as a podcast but it is a song (the form starts on "Podcast"): cut it as a music video
  const k = await db.one<{ kind: string; title: string; assets: string | null }>("select kind, title, assets from kits where id=$1", [kit.id]);
  if (k && k.kind === "podcast" && k.assets && looksLikeSong(k.assets, d.duration, k.title)) {
    await db.query("update kits set kind='song' where id=$1", [kit.id]);
  }

  // moments: the same picker as the staff button; without an API key (or credit) the video is still ready for manual marking
  await db.query("update ingest_jobs set step='moments', pct=0, message='AI-ul alege momentele', updated_at=now() where id=$1", [job.id]);
  let note = "gata de verificat";
  try {
    const r = await aiMomentsForKit(db, kit.id);
    note = `${r.moments} momente`;
  } catch (e) {
    note = `fără momente: ${(e as Error).message} · marcați-le manual sau reîncercați AI`;
  }
  await db.query("update kits set status='pending' where id=$1", [kit.id]);
  await db.query("update ingest_jobs set status='done', step='ready', pct=1, message=$2, updated_at=now() where id=$1", [job.id, note]);
}
