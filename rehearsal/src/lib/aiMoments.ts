import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import type { Db } from "@/db";
import { AppError } from "./errors";

/**
 * AI moments for a kit: the in-app version of ai-clipper's pick_moments.py. The kit's transcript (precomputed word
 * timings, <assets>.words.json) and loudness (<assets>.energy.json) go to Claude with the rubric for the kind of
 * material; the answer is snapped to word boundaries, kept to 7-60 s, and replaces the kit's moments.
 *
 * Who answers: by default Claude Code on this machine (`claude -p`, signed in with the user's Claude plan, so no
 * separate API account or key); with ANTHROPIC_API_KEY set, the Claude API instead (billed to that Console account).
 */

const MODEL = process.env.AI_MOMENTS_MODEL ?? "claude-sonnet-5-5";
const PRICE: Record<string, [number, number]> = { "claude-sonnet-5-5": [2, 10], "claude-opus-5-5": [4, 20], "claude-haiku-5-5": [0.1, 0.5] };
const KINDS = ["chorus", "intro", "loop", "verse", "hype", "exclusive", "outro", "quote", "story", "reaction"] as const;

const RUBRIC = `You pick moments from a long video that fans will cut into vertical clips (TikTok / Reels / Shorts) for the artist's fan club.
Labels and reasons are shown to Romanian fans and to the artist's team: write them in Romanian.

By kind of material:
- song (official music video): the choruses (kind "chorus"); a strong intro or hook opening ("intro"); one short chantable
  loop of 7-10 s ("loop"); a verse with caption-friendly lines that looks good ("verse"). Usually 4-6 moments.
- concert: song choruses the crowd sings ("chorus"); song intros that hit; moments where the crowd screams, a drop,
  "Hey!" chants, the loudest windows ("hype"); premieres, guests, the artist talking to the crowd ("exclusive");
  at most one thank-you / outro ("outro"). Use the loudness column: louder = more atmosphere. 8-10 moments for ~40 min.
- podcast / interview: about the GUEST ARTIST (the person fans follow), not the host: strong or inspiring statements
  ("quote"), stories with a punchline ("story"), funny reactions ("reaction"), emotional or vulnerable confessions
  ("quote"). 20-45 s each, the clip must make sense on its own. About 1 moment per 7 minutes.

Hard rules:
- A moment is a contiguous range of transcript lines, 7-50 s (never longer: over 60 s gets cut mid-sentence).
- Start at the start of a sentence and end after the last word of one; use first_words / last_words to cut inside a line.
- Brand safety: this is the artist's official fan club. Skip self-harm, violence, sexual content, drugs, mocking
  people, and anything that would embarrass the artist or a third party. Skip covers of other artists' songs.
- Don't invent song titles; if unsure, label by the lyric or the quote itself. Moments must not overlap; spread them
  over the whole video.
- why: one Romanian sentence for the artist's team. score: 0-1, how well it will do as a short clip.`;

const SCHEMA = {
  type: "object",
  properties: {
    moments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          start_line: { type: "integer" },
          end_line: { type: "integer" },
          first_words: { type: "string", description: "the clip's first 2-4 words, copied exactly from start_line" },
          last_words: { type: "string", description: "the clip's last 2-4 words, copied exactly from end_line" },
          kind: { type: "string", enum: KINDS },
          why: { type: "string" },
          score: { type: "number" },
        },
        required: ["label", "start_line", "end_line", "first_words", "last_words", "kind", "why", "score"],
        additionalProperties: false,
      },
    },
  },
  required: ["moments"],
  additionalProperties: false,
} as const;

type W = [string, number, number];
interface Line { i0: number; i1: number; start: number; end: number; text: string }
interface Picked { label: string; start_line: number; end_line: number; first_words: string; last_words: string; kind: string; why: string; score: number }

const mmss = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function readAsset<T>(base: string, ext: string): T | null {
  const file = path.join(process.cwd(), "public", `${base}${ext}`);
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as T) : null;
}

/** Transcript lines: break after sentence punctuation, on pauses over 0.8 s, or every 16 words. */
function toLines(words: W[]): Line[] {
  const out: Line[] = [];
  let i0 = 0;
  for (let i = 0; i < words.length; i++) {
    const end = /[.?!…]$/.test(words[i][0]) || i === words.length - 1 || words[i + 1][1] - words[i][2] > 0.8 || i - i0 >= 15;
    if (end) {
      out.push({ i0, i1: i, start: words[i0][1], end: words[i][2], text: words.slice(i0, i + 1).map((w) => w[0]).join(" ") });
      i0 = i + 1;
    }
  }
  return out;
}

function findSeq(words: W[], from: number, to: number, phrase: string, last: boolean): number | null {
  const p = phrase.split(/\s+/).map(norm).filter(Boolean);
  if (!p.length) return null;
  const hits: number[] = [];
  for (let i = from; i + p.length - 1 <= to; i++) if (p.every((x, k) => norm(words[i + k][0]) === x)) hits.push(i);
  if (!hits.length) return null;
  return last ? hits[hits.length - 1] + p.length - 1 : hits[0];
}

/** Word range -> seconds, padded 0.2 s before / 0.4 s after but never into a neighbouring word; trimmed to 60 s at a sentence end. */
function snap(words: W[], a: number, b: number): [number, number] | null {
  const mid = (w: W) => (w[1] + w[2]) / 2;
  const st = Math.max(words[a][1] - 0.2, a > 0 ? mid(words[a - 1]) + 0.02 : 0);
  let j = b;
  while (j > a && words[j][2] + 0.4 - st > 60) j--;
  if (j < b) { // over 60 s: back off to the last sentence end that fits
    let k = j;
    while (k > a && !/[.?!…]$/.test(words[k][0])) k--;
    if (k > a) j = k;
  }
  const en = Math.min(words[j][2] + 0.4, j + 1 < words.length ? mid(words[j + 1]) - 0.02 : words[j][2] + 0.4);
  return en - st >= 7 ? [Math.round(st * 100) / 100, Math.round(en * 100) / 100] : null;
}

function shortLine(ws: string[], max = 46): string {
  let line = "";
  for (const w of ws) {
    if (line.length + w.length + 1 > max) return line.replace(/[,;:.!?]+$/, "") + "…";
    line = `${line} ${w}`.trim();
  }
  return line;
}

export async function aiMomentsForKit(db: Db, kitId: number) {
  const kit = await db.one<{ id: number; title: string; kind: string; assets: string | null; duration_s: number | null; artist_id: number }>(
    "select id, title, kind, assets, duration_s, artist_id from kits where id=$1", [kitId]);
  if (!kit) throw new AppError("NOT_FOUND", "Kit not found", 404);
  if (!kit.assets) throw new AppError("NO_TRANSCRIPT", "This kit has no transcript yet (run ai-clipper on its video first)");
  const words = readAsset<W[]>(kit.assets, ".words.json");
  if (!words?.length) throw new AppError("NO_TRANSCRIPT", "This kit has no transcript yet (run ai-clipper on its video first)");
  const energy = readAsset<{ window: number; lufs: Record<string, number> }>(kit.assets, ".energy.json");
  const artist = await db.one<{ name: string }>("select name from artists where id=$1", [kit.artist_id]);

  const lines = toLines(words);
  const lufs = (t: number) => energy?.lufs[String(Math.floor(t / energy.window) * energy.window)];
  const sheet = lines.map((l, i) => {
    const e = energy ? `\t${(lufs(l.start) ?? NaN).toFixed(0)}LUFS` : "";
    return `${i}\t${mmss(l.start)}${e}\t${l.text}`;
  }).join("\n");
  const prompt = `Material: ${kit.title} | artist: ${artist?.name ?? "?"} | kind: ${kit.kind} | duration: ${mmss(kit.duration_s ?? lines.at(-1)!.end)}\n`
    + `Transcript lines (index, time, ${energy ? "loudness, " : ""}text):\n\n${sheet}`;

  const answer = process.env.ANTHROPIC_API_KEY ? await viaApi(prompt) : await viaClaudeCode(prompt);
  const picked = answer.moments;

  // map lines -> word ranges, snap, drop overlaps
  const used: [number, number][] = [];
  const rows: { start: number; end: number; label: string; lyric: string; kind: string; why: string; score: number }[] = [];
  for (const m of [...picked].sort((x, y) => x.start_line - y.start_line)) {
    const L0 = lines[Math.max(0, m.start_line)], L1 = lines[Math.min(lines.length - 1, m.end_line)];
    if (!L0 || !L1 || L1.i1 < L0.i0) continue;
    const a = findSeq(words, L0.i0, L0.i1, m.first_words, false) ?? L0.i0;
    const b = findSeq(words, L1.i0, L1.i1, m.last_words, true) ?? L1.i1;
    if (b <= a || used.some(([u0, u1]) => !(b < u0 || a > u1))) continue;
    const t = snap(words, a, b);
    if (!t) continue;
    used.push([a, b]);
    rows.push({ start: t[0], end: t[1], label: m.label.trim().slice(0, 120), lyric: shortLine(words.slice(a, b + 1).map((w) => w[0])),
      kind: (KINDS as readonly string[]).includes(m.kind) ? m.kind : "quote", why: m.why.trim().slice(0, 300), score: Math.min(1, Math.max(0, m.score)) });
  }
  if (!rows.length) throw new AppError("AI_EMPTY", "The model returned no usable moments; try again");

  await db.tx(async (t) => {
    await t.query("update clips set moment_id=null where moment_id in (select id from kit_moments where kit_id=$1)", [kitId]);
    await t.query("delete from kit_moments where kit_id=$1", [kitId]);
    let sort = 0;
    for (const r of rows) {
      await t.query("insert into kit_moments (kit_id,start_s,end_s,label,lyric,sort,kind,why,score) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [kitId, r.start, r.end, r.label, r.lyric, sort++, r.kind, r.why, r.score]);
    }
  });
  return { moments: rows.length, model: answer.model, via: answer.via, inputTokens: answer.inputTokens, outputTokens: answer.outputTokens, costUsd: answer.costUsd };
}

interface Answer { moments: Picked[]; model: string; via: "claude-code" | "api"; inputTokens: number; outputTokens: number; costUsd: number }

/** Claude Code in print mode: the user's Claude plan, no API key. Isolated: no tools, no user settings or hooks. */
async function viaClaudeCode(prompt: string): Promise<Answer> {
  const bin = process.env.CLAUDE_BIN ?? path.join(os.homedir(), ".local", "bin", "claude");
  const args = ["-p", "--model", MODEL, "--output-format", "json", "--tools", "", "--setting-sources", "", "--no-session-persistence",
    "--system-prompt", RUBRIC, "--json-schema", JSON.stringify(SCHEMA)];
  const out: string = await new Promise((resolve, reject) => {
    const child = spawn(fs.existsSync(/*turbopackIgnore: true*/ bin) ? bin : "claude", args, { cwd: os.tmpdir(), env: { ...process.env, ANTHROPIC_API_KEY: "" } });
    let stdout = "", stderr = "";
    const timer = setTimeout(() => { child.kill("SIGTERM"); reject(new AppError("AI_TIMEOUT", "Claude took too long; try again")); }, 6 * 60_000);
    child.stdout.on("data", (b: Buffer) => { stdout += b.toString(); });
    child.stderr.on("data", (b: Buffer) => { stderr = (stderr + b.toString()).slice(-600); });
    child.on("error", (e) => { clearTimeout(timer); reject(new AppError("AI_NO_CLAUDE", `Claude Code is not available on this machine (${e.message})`)); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0 || stdout.trim().startsWith("{")) resolve(stdout); else reject(new AppError("AI_ERROR", `Claude Code exited ${code}: ${stderr.slice(-300)}`));
    });
    child.stdin.end(prompt);
  });
  let d: { is_error?: boolean; result?: string; structured_output?: { moments?: Picked[] }; total_cost_usd?: number;
    usage?: { input_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number; output_tokens?: number } };
  try { d = JSON.parse(out); } catch { throw new AppError("AI_ERROR", "Claude Code returned something unreadable; try again"); }
  if (d.is_error) {
    const r = d.result ?? "";
    if (/log ?in|not logged|authenticat/i.test(r)) throw new AppError("AI_AUTH", "Claude Code is not signed in: run `claude` once and log in with your Claude account");
    if (/limit|usage/i.test(r)) throw new AppError("AI_LIMIT", `Your Claude plan's usage limit was reached: ${r.slice(0, 160)}`);
    throw new AppError("AI_ERROR", `Claude Code: ${r.slice(0, 200)}`);
  }
  const moments = d.structured_output?.moments ?? (() => { try { return (JSON.parse(d.result ?? "{}") as { moments?: Picked[] }).moments; } catch { return undefined; } })();
  if (!moments) throw new AppError("AI_EMPTY", "Claude returned no moments; try again");
  const u = d.usage ?? {};
  return {
    moments, model: MODEL, via: "claude-code", outputTokens: u.output_tokens ?? 0,
    inputTokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
    costUsd: 0, // covered by the Claude plan (Claude Code reports a list-price estimate, not a charge)
  };
}

/** Claude API with ANTHROPIC_API_KEY (Console account, billed per token). */
async function viaApi(prompt: string): Promise<Answer> {
  const client = new Anthropic();
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    system: RUBRIC,
    messages: [{ role: "user", content: prompt }],
    output_config: { effort: "high", format: { type: "json_schema", schema: SCHEMA as unknown as Record<string, unknown> } },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  } as unknown as Anthropic.Beta.Messages.MessageCreateParamsNonStreaming).catch((e: unknown) => {
    // readable errors for the staff page instead of a generic 500
    if (e instanceof Anthropic.AuthenticationError) throw new AppError("AI_AUTH", "The Anthropic API key is not valid");
    if (e instanceof Anthropic.RateLimitError) throw new AppError("AI_BUSY", "The Anthropic API is rate-limiting; try again in a minute");
    if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message)) {
      throw new AppError("AI_NO_CREDIT", "The Anthropic account has no credit left: add credits in the Console (Plans & Billing)");
    }
    if (e instanceof Anthropic.APIError) throw new AppError("AI_ERROR", `Anthropic API: ${e.message}`);
    throw e;
  });
  if (res.stop_reason === "refusal") throw new AppError("AI_REFUSED", "The model declined this material");
  if (res.stop_reason === "max_tokens") throw new AppError("AI_CUT", "The answer was cut off; try again");
  const text = res.content.find((b) => b.type === "text");
  const moments = (JSON.parse(text && "text" in text ? text.text : "{}") as { moments?: Picked[] }).moments ?? [];
  const [pin, pout] = PRICE[res.model] ?? [0, 0];
  return {
    moments, model: res.model, via: "api", inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens,
    costUsd: Math.round(((res.usage.input_tokens * pin + res.usage.output_tokens * pout) / 1e6) * 1000) / 1000,
  };
}

/** exported for tests */
export const __test = { toLines, snap, findSeq };
