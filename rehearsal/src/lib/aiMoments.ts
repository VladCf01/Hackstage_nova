import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import type { Db } from "@/db";
import { AppError } from "./errors";
import { maxClipS } from "./clipLength";
import { songMap, type SongMap } from "./lyrics";

/**
 * AI moments for a kit: the in-app version of ai-clipper's pick_moments.py. The kit's transcript (precomputed word
 * timings, <assets>.words.json) and loudness (<assets>.energy.json) go to Claude with the rubric for the kind of
 * material. A second, editor pass re-reads each pick with the transcript and loudness around it and moves its edges:
 * a podcast clip opens with its context and ends on a finished thought; a song or concert clip keeps the whole chorus,
 * lets an intro run into the chorus it builds to, and lets the music ring after the last word. Code guards then snap
 * every edge to a real sentence or phrase end. Lengths per kind in lib/clipLength. The result replaces the kit's moments.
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
- song (official music video): each chorus IN FULL, from its first line to its last, plus the music after the last
  word until the phrase resolves (kind "chorus"); an intro or pre-chorus that builds momentum runs INTO the chorus or
  drop it builds to and keeps that whole chorus ("intro"); one short chantable loop of 7-10 s ("loop"); a verse with
  caption-friendly lines that looks good, together with its pre-chorus, run into the chorus when it fits ("verse").
  Usually 4-6 moments. The last chorus is the chorus itself (the clip fades out after it), not the outro.
  Song clip lengths: give the clippers a choice, 6-9 moments, short AND long versions of the best parts (they may
  overlap): short 15-25 s (one chorus or half of it, a hook), medium 25-40 s (a full chorus, a verse into its
  chorus), long 40-60 s (intro or verse through a full chorus). Never cut a chorus in the middle of a line.
- concert: song choruses the crowd sings, in full ("chorus"); a song intro that builds, run into its chorus ("intro");
  moments where the crowd screams, a drop, "Hey!" chants, the loudest stretches, kept until the energy comes down
  ("hype"); premieres, guests, the artist talking to the crowd, until they finish speaking ("exclusive"); at most one
  thank-you / outro ("outro"). 8-10 moments for ~40 min.
- music (song and concert): the loudness column is the energy curve (LUFS every line; louder = more energy). A
  build-up is loudness rising line after line; the payoff is the loudest lines after it. Never cut while it is still
  rising or at its peak: end after the payoff, where the phrase ends and the loudness eases. lead_s: seconds of music
  BEFORE the first sung word to keep (an instrumental intro, a beat drop-in, the crowd before the chorus; 0-8).
  tail_s: seconds of music AFTER the last word (the last note ringing, the hook, the crowd's reaction; 0-8).
- podcast / interview: about the GUEST ARTIST (the person fans follow), not the host: strong or inspiring statements
  ("quote"), stories with a punchline ("story"), funny reactions ("reaction"), emotional or vulnerable confessions
  ("quote"); a song the artist performs in the studio: its chorus in full ("chorus"). The clip must make sense on its
  own to someone who never saw the episode. About 1 moment per 6 minutes (a 90-minute episode: 12-15 moments).
  Let each moment run as long as its idea needs, and no longer:
  * funny: the setup, the punchline AND the laugh or reaction after it (usually 20-60 s);
  * emotional, vulnerable or inspiring: the whole point until it lands, plus the beat after it (usually 30-90 s);
  * story: from the first line that sets it up to its resolution or punchline (up to 90 s).
  If the guest answers a question, start at the host's question when the answer needs it to make sense.

Hard rules:
- A moment is a contiguous range of transcript lines. Length, including lead_s and tail_s: song 7-70 s, concert
  7-85 s, podcast 15-85 s (the app cuts anything longer: 75 s for a song, 90 s for a concert or podcast).
- A great moment clipped short is worse than a slightly long one: never cut the best part, never stop in the middle of
  a sung line or a sentence.
- Start at the start of a sentence and end after the last word of a FINISHED thought: never on a connector or a half
  sentence ("deci", "și", "dar", "că", "e", "la...", "nu"), never while the speaker is still going. Use first_words /
  last_words to cut inside a line. A line starting with ⏸ follows a pause: in a podcast often a new turn or a new idea,
  in music an instrumental break or a new section. For a podcast, lead_s and tail_s are 0.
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
          lead_s: { type: "number", description: "music: seconds kept before the first word (0-8); podcast: 0" },
          tail_s: { type: "number", description: "music: seconds kept after the last word (0-8); podcast: 0" },
          kind: { type: "string", enum: KINDS },
          why: { type: "string" },
          score: { type: "number" },
        },
        required: ["label", "start_line", "end_line", "first_words", "last_words", "lead_s", "tail_s", "kind", "why", "score"],
        additionalProperties: false,
      },
    },
  },
  required: ["moments"],
  additionalProperties: false,
} as const;

const REVIEW_RUBRIC = `You are the editor checking clips cut from a podcast for the artist's fan club (TikTok / Reels / Shorts).
For each candidate you get its current first and last line and the transcript around it, with line indices.
Fix the edges so that someone who never saw the episode understands it and feels it end:
- START: at the beginning of a sentence; if it is an answer that needs the host's question, start at the question.
- END: after the last word of a finished thought. Funny: keep the punchline and the laugh/reaction after it.
  Emotional or inspiring: keep going until the point lands. Story: until its resolution. Never end on a connector or a
  half sentence ("deci", "și", "dar", "că", "e", "la...", "nu"), never while the speaker is still mid-idea.
- Length 15-85 s (shown per line as time). Shorten only when the clip drags past its point.
- The clip must CONTAIN what its label promises: if the label is about a thank-you, a story's twist or an answer,
  make sure that part is inside, not just after the end.
- keep=false is rare: only when it is not brand-safe or makes no sense even with better edges. Otherwise fix it.
Return every candidate by its id. first_words / last_words: 2-4 words copied exactly from start_line / end_line.
lead_s and tail_s: 0.`;

const MUSIC_REVIEW_RUBRIC = `You are the editor checking clips cut from a music video or a concert for the artist's fan club (TikTok / Reels).
For each candidate you get its current first and last line and the lyrics around it, with line indices, times and the
loudness of each line (LUFS: louder = more energy; a build-up is loudness rising line after line).
Fix the edges so the clip feels complete and never cuts the best part:
- chorus: the WHOLE chorus, from its first line to its last; if the chorus repeats right away, keep the repeat when it fits.
  The last chorus is the chorus itself, not the outro after it: the clip fades out at its end.
- loop: one short chantable line, 7-15 s; keep it short. A full chorus is "chorus", never "loop".
- verse: the verse WITH its pre-chorus, running into the chorus it leads to when it fits. Never leave two clips where
  one ends exactly where the next starts (a verse cut off from its pre-chorus): make it one clip.
- intro / build-up: if it rises into a chorus, a drop or a hype part, run it through that payoff and the whole chorus.
- hype: keep it until the energy comes down, not at its peak.
- END after the last word of a sung phrase, where the loudness eases or a section ends; never mid-line, never while the
  energy is still rising. tail_s: seconds of music after the last word (last note ringing, the hook, the crowd), 0-8.
- START at the beginning of a phrase. lead_s: seconds of music before the first word worth keeping (instrumental
  intro, beat drop-in, crowd before the chorus), 0-8.
- Length including lead_s and tail_s: song clips 15-60 s, keep the mix of short and long versions you were given (do
  not stretch the short ones into long ones); concert up to 85 s. Never cut a chorus in the middle of a line.
- keep=false is rare: only when it is not brand-safe or makes no sense even with better edges. Otherwise fix it.
Return every candidate by its id. first_words / last_words: 2-4 words copied exactly from start_line / end_line.`;

const REVIEW_SCHEMA = {
  type: "object",
  properties: {
    moments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "integer" },
          keep: { type: "boolean" },
          start_line: { type: "integer" },
          end_line: { type: "integer" },
          first_words: { type: "string" },
          last_words: { type: "string" },
          lead_s: { type: "number" },
          tail_s: { type: "number" },
          note: { type: "string", description: "one short English note: what you changed and why" },
        },
        required: ["id", "keep", "start_line", "end_line", "first_words", "last_words", "lead_s", "tail_s", "note"],
        additionalProperties: false,
      },
    },
  },
  required: ["moments"],
  additionalProperties: false,
} as const;

interface Reviewed { id: number; keep: boolean; start_line: number; end_line: number; first_words: string; last_words: string; lead_s: number; tail_s: number; note: string }

const SECTION_RUBRIC = `You pick moments from an official music video for the artist's fan club (TikTok / Reels / Shorts).
You get the song as a map of sections found from its real lyrics: section ids, times, loudness (LUFS, louder = more
energy) and the lyric lines. The map's edges are exact; you only choose which sections make each clip.
Give the clippers a choice of lengths: 7-10 moments, short AND long versions of the best parts; they may overlap.
- short (15-25 s): one chorus section (a chorus may be split in halves: one half is a good short clip), a hook.
- medium (25-40 s): a full chorus (both halves, consecutive chorus sections), or a verse into the chorus's first half.
- long (40-70 s): the intro or first verse through the first full chorus; a verse through the next full chorus.
- "loop": a "tag" section or a short hook of 7-15 s.
Kinds: "chorus", "intro", "verse", "loop". Every chorus clip ends at the end of a chorus section, never inside one;
the last chorus is the chorus itself, not the outro. Each clip spans whole sections from from_section to to_section
(inclusive); the app adds a little music before and after. lead_s and tail_s: 0. Never return two clips with the
same sections. Labels and reasons in Romanian; why: one sentence
for the artist's team; score 0-1, how well it will do as a short clip.`;

const SECTION_SCHEMA = {
  type: "object",
  properties: {
    moments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          from_section: { type: "integer", description: "-1 = from the very start of the video" },
          to_section: { type: "integer" },
          lead_s: { type: "number" },
          tail_s: { type: "number" },
          kind: { type: "string", enum: ["intro", "chorus", "verse", "loop"] },
          why: { type: "string" },
          score: { type: "number" },
        },
        required: ["label", "from_section", "to_section", "lead_s", "tail_s", "kind", "why", "score"],
        additionalProperties: false,
      },
    },
  },
  required: ["moments"],
  additionalProperties: false,
} as const;

interface SectionPick { label: string; from_section: number; to_section: number; lead_s: number; tail_s: number; kind: string; why: string; score: number }
interface Row { start: number; end: number; label: string; lyric: string; kind: string; why: string; score: number }

type W = [string, number, number];
interface Line { i0: number; i1: number; start: number; end: number; text: string }
interface Picked { label: string; start_line: number; end_line: number; first_words: string; last_words: string; lead_s: number; tail_s: number; kind: string; why: string; score: number }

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

/** Romanian words a finished thought does not end on, and a standalone clip does not open with. */
const DANGLING = new Set(["si", "și", "dar", "deci", "ca", "că", "e", "la", "nu", "adica", "adică", "pentru", "care", "iar", "sau", "ori",
  "daca", "dacă", "cand", "când", "unde", "cu", "de", "in", "în", "pe", "din", "a", "al", "o", "un", "mai", "sa", "să", "ce", "cum", "gen",
  "practic", "asa", "așa", "fiindca", "fiindcă", "pentruca", "pentrucă", "ci", "ba", "the", "and", "but", "so"]);
const OPENERS = new Set(["si", "și", "dar", "deci", "ca", "că", "adica", "adică", "iar", "sau", "fiindca", "fiindcă", "ci"]);
const bare = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** True when the clip may end after word j: the sentence closes (or a long pause follows) and the word is not a connector. */
function endsThought(words: W[], j: number): boolean {
  const w = words[j][0];
  if (DANGLING.has(bare(w))) return false;
  if (/(\.\.\.|…)$/.test(w)) return false; // trailing off: the speaker goes on
  if (/[.?!]["”»]?$/.test(w)) return true;
  return j + 1 >= words.length || words[j + 1][1] - words[j][2] > 1.2;
}

/**
 * Moves a clip's last word to a real end of thought: forward to the next one that fits in maxS (the speaker usually
 * finishes within a sentence or two), else back to the last one inside the clip, else leaves it.
 */
function fixEnd(words: W[], a: number, b: number, maxS: number): number {
  if (endsThought(words, b)) return b;
  const st = words[a][1];
  for (let k = b + 1; k < words.length && words[k][2] + 0.4 - st <= maxS; k++) if (endsThought(words, k)) return k;
  for (let k = b - 1; k > a && words[k][2] - st >= 7; k--) if (endsThought(words, k)) return k;
  return b;
}

/**
 * A clip opening mid-sentence ("aici, tu prima dată…") or on "Deci…", "Și…", "Dar…" starts mid-idea: move back to
 * that sentence's start if it still fits.
 */
function fixStart(words: W[], a: number, b: number, maxS: number): number {
  const opensSentence = a === 0 || endsThought(words, a - 1) || words[a][1] - words[a - 1][2] > 0.8;
  if (opensSentence && !OPENERS.has(bare(words[a][0]))) return a;
  for (let k = a - 1; k >= 0 && a - k <= 40 && words[b][2] + 0.4 - words[k][1] <= maxS; k--) {
    if (k === 0 || endsThought(words, k - 1) || words[k][1] - words[k - 1][2] > 0.8) return k;
  }
  return a;
}

/** In music a sung phrase ends where the voice stops for a breath: a gap of 0.6 s or more before the next word. */
const phraseEnds = (words: W[], j: number) => j + 1 >= words.length || words[j + 1][1] - words[j][2] >= 0.6;

/** Music: the last word moves forward to the end of its sung phrase (else back to an earlier one inside the clip). */
function fixMusicEnd(words: W[], a: number, b: number, maxS: number): number {
  if (phraseEnds(words, b)) return b;
  const st = words[a][1];
  for (let k = b + 1; k < words.length && words[k][2] - st <= maxS - 0.6; k++) if (phraseEnds(words, k)) return k;
  for (let k = b - 1; k > a && words[k][2] - st >= 7; k--) if (phraseEnds(words, k)) return k;
  return b;
}

/** Music: the first word moves back to the start of its sung phrase if that still fits. */
function fixMusicStart(words: W[], a: number, b: number, maxS: number): number {
  for (let k = a; k >= 0 && a - k <= 24 && words[b][2] - words[k][1] <= maxS - 0.6; k--) {
    if (k === 0 || words[k][1] - words[k - 1][2] >= 0.6) return k;
  }
  return a;
}

/**
 * Music: word range -> seconds with the music around it. lead_s / tail_s (the model's choice, 0-8 s) are kept inside
 * the instrumental gaps (never into a neighbouring sung word), at least 0.3 s / 0.8 s so a phrase never starts or
 * ends dry; over maxS the tail gives way first, then the lead, then the last phrase.
 */
function snapMusic(words: W[], a: number, b: number, maxS: number, lead: number, tail: number): [number, number] | null {
  const room0 = a > 0 ? words[a][1] - words[a - 1][2] - 0.1 : words[a][1];
  let j = b;
  for (;;) {
    const room1 = j + 1 < words.length ? words[j + 1][1] - words[j][2] - 0.1 : 8;
    let pre = Math.max(0, Math.min(Math.max(0.3, lead || 0), 8, room0));
    let post = Math.max(0, Math.min(Math.max(0.8, tail || 0), 8, room1));
    const body = words[j][2] - words[a][1];
    const over = body + pre + post - maxS;
    if (over > 0) { const cut = Math.min(over, Math.max(0, post - 0.4)); post -= cut; }
    const over2 = body + pre + post - maxS;
    if (over2 > 0) pre = Math.max(0, pre - over2);
    if (body + pre + post <= maxS + 0.01 || j <= a) {
      const st = Math.max(0, words[a][1] - pre), en = words[j][2] + post;
      return en - st >= 7 ? [Math.round(st * 100) / 100, Math.round(en * 100) / 100] : null;
    }
    let k = j - 1; // still too long: drop the last phrase
    while (k > a && !phraseEnds(words, k)) k--;
    if (k <= a) return null;
    j = k;
  }
}

/**
 * Word range -> seconds, padded 0.2 s before / 0.4 s after but stopping short of the neighbouring words (cutting at
 * the middle of the next word let its first syllable in: "...Am plecat. De"); trimmed to maxS at a sentence end.
 */
function snap(words: W[], a: number, b: number, maxS = 60): [number, number] | null {
  const st = Math.max(0, Math.min(words[a][1], Math.max(words[a][1] - 0.2, a > 0 ? words[a - 1][2] + 0.03 : 0)));
  let j = b;
  while (j > a && words[j][2] + 0.4 - st > maxS) j--;
  if (j < b) { // over maxS: back off to the last sentence end that fits
    let k = j;
    while (k > a && !/[.?!…]$/.test(words[k][0])) k--;
    if (k > a) j = k;
  }
  const en = Math.max(words[j][2], Math.min(words[j][2] + 0.4, j + 1 < words.length ? words[j + 1][1] - 0.05 : words[j][2] + 0.4));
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

  const maxS = maxClipS(kit.kind);
  const ask = <T,>(system: string, user: string, schema: object) =>
    process.env.ANTHROPIC_API_KEY ? viaApi<T>(system, user, schema) : viaClaudeCode<T>(system, user, schema);

  // songs with real lyrics found online: pick from the song's sections, whose edges come from the lyrics, not the model
  if (kit.kind === "song") {
    const map = await songMap(kit.assets, kit.title, artist?.name ?? "", kit.duration_s, words);
    if (map) return fromSections(db, kitId, kit, map, energy, maxS, ask, words);
  }

  const lines = toLines(words);
  const lufs = (t: number) => energy?.lufs[String(Math.floor(t / energy.window) * energy.window)];
  const row = (i: number) => {
    const l = lines[i];
    const e = energy ? `\t${(lufs(l.start) ?? NaN).toFixed(0)}LUFS` : "";
    const pause = i > 0 && l.start - lines[i - 1].end > 1 ? "⏸ " : "";
    return `${i}\t${mmss(l.start)}${e}\t${pause}${l.text}`;
  };
  const sheet = lines.map((_, i) => row(i)).join("\n");
  // how many moments to aim for: the rubric's rate, said as a number (a bare rate came back with half as many)
  const durMin = (kit.duration_s ?? lines.at(-1)!.end) / 60;
  const want = kit.kind === "podcast" ? Math.max(4, Math.round(durMin / 6)) : kit.kind === "concert" ? Math.max(4, Math.round(durMin / 4.5)) : 7;
  const prompt = `Material: ${kit.title} | artist: ${artist?.name ?? "?"} | kind: ${kit.kind} | duration: ${mmss(kit.duration_s ?? lines.at(-1)!.end)}\n`
    + `Aim for about ${want} moments (fewer only if the material really has no more good ones), spread over the whole video.\n`
    + `Transcript lines (index, time, ${energy ? "loudness, " : ""}text):\n\n${sheet}`;

  const answer = await ask<Picked>(RUBRIC, prompt, SCHEMA);
  let picked = answer.moments;
  const firstPass = picked.length;
  let review: Answer<Reviewed> | null = null;

  // a second, editor pass over each pick with the transcript (and, for music, the loudness) around it
  const music = kit.kind === "song" || kit.kind === "concert";
  if (picked.length) {
    const blocks = picked.map((m, id) => {
      const s0 = Math.max(0, m.start_line - 12), s1 = Math.min(lines.length - 1, m.end_line + 20);
      const ctx = Array.from({ length: s1 - s0 + 1 }, (_, k) => row(s0 + k)).join("\n");
      const lt = music ? `, lead_s ${m.lead_s ?? 0}, tail_s ${m.tail_s ?? 0}` : "";
      return `## Candidate ${id} (${m.kind}): ${m.label}\nNow lines ${m.start_line}-${m.end_line}, "${m.first_words}" … "${m.last_words}"${lt}\n${ctx}`;
    }).join("\n\n");
    try {
      review = await ask<Reviewed>(music ? MUSIC_REVIEW_RUBRIC : REVIEW_RUBRIC,
        `Material: ${kit.title} | artist: ${artist?.name ?? "?"} | kind: ${kit.kind}\n\n${blocks}`, REVIEW_SCHEMA);
      const byId = new Map(review.moments.map((r) => [r.id, r]));
      picked = picked.flatMap((m, id) => {
        const r = byId.get(id);
        if (!r) return [m];
        if (!r.keep) return [];
        return [{ ...m, start_line: r.start_line, end_line: r.end_line, first_words: r.first_words, last_words: r.last_words, lead_s: r.lead_s, tail_s: r.tail_s }];
      });
    } catch {
      // the first pass alone is still usable; the code guards below fix the edges
      review = null;
    }
  }

  // map lines -> word ranges, snap, drop overlaps
  const used: [number, number][] = [];
  const rows: Row[] = [];
  for (const m of [...picked].sort((x, y) => x.start_line - y.start_line)) {
    const L0 = lines[Math.max(0, m.start_line)], L1 = lines[Math.min(lines.length - 1, m.end_line)];
    if (!L0 || !L1 || L1.i1 < L0.i0) continue;
    let a = findSeq(words, L0.i0, L0.i1, m.first_words, false) ?? L0.i0;
    let b = findSeq(words, L1.i0, L1.i1, m.last_words, true) ?? L1.i1;
    if (b <= a) continue;
    if (kit.kind === "podcast") { b = fixEnd(words, a, b, maxS); a = fixStart(words, a, b, maxS); }
    const loop = m.kind === "loop";
    if (music && !loop) {
      b = fixMusicEnd(words, a, b, maxS);
      // a song chorus clip over 35 s has run into the outro: end at the chorus's closing breath, the first pause of
      // 1.2 s or more after its first 20 s (the clip fades out there)
      if (kit.kind === "song" && m.kind === "chorus" && words[b][2] - words[a][1] > 35) {
        for (let k = a; k < b; k++) {
          // Whisper stretches a held last word to the next one; count a sung word as at most 0.8 s
          const sungEnd = Math.min(words[k][2], words[k][1] + 0.8);
          if (sungEnd - words[a][1] >= 20 && words[k + 1][1] - sungEnd >= 1.2) { b = k; break; }
        }
      }
      a = fixMusicStart(words, a, b, maxS);
    }
    // music moments may share a stretch (an intro+chorus and the chorus alone are both good clips); drop only near-repeats
    const clash = ([u0, u1]: [number, number]) => {
      const ov = Math.min(b, u1) - Math.max(a, u0) + 1;
      if (ov <= 0) return false;
      // music: a chorus inside a longer intro clip is a different clip; only near-identical ranges are repeats
      return music ? ov / Math.max(b - a + 1, u1 - u0 + 1) > 0.8 : true;
    };
    // a short loop is its own kind of clip: keep it even inside a longer moment
    if (!(music && loop) && used.some(clash)) continue;
    const t = music ? snapMusic(words, a, b, loop ? 15 : maxS, m.lead_s, m.tail_s) : snap(words, a, b, maxS);
    if (!t) continue;
    if (kit.duration_s && t[1] > kit.duration_s) t[1] = kit.duration_s; // the music after the last word stops at the video's end
    if (!(music && loop)) used.push([a, b]); // a loop never blocks a longer moment
    rows.push({ start: t[0], end: t[1], label: m.label.trim().slice(0, 120), lyric: shortLine(words.slice(a, b + 1).map((w) => w[0])),
      kind: (KINDS as readonly string[]).includes(m.kind) ? m.kind : "quote", why: m.why.trim().slice(0, 300), score: Math.min(1, Math.max(0, m.score)) });
  }
  if (!rows.length) throw new AppError("AI_EMPTY", "The model returned no usable moments; try again");
  await saveMoments(db, kitId, rows);
  const r = review;
  return {
    moments: rows.length, firstPass, afterReview: picked.length, model: answer.model, via: answer.via, reviewed: !!r,
    inputTokens: answer.inputTokens + (r?.inputTokens ?? 0), outputTokens: answer.outputTokens + (r?.outputTokens ?? 0),
    costUsd: Math.round((answer.costUsd + (r?.costUsd ?? 0)) * 1000) / 1000,
  };
}

async function saveMoments(db: Db, kitId: number, rows: Row[]) {
  await db.tx(async (t) => {
    await t.query("update clips set moment_id=null where moment_id in (select id from kit_moments where kit_id=$1)", [kitId]);
    await t.query("delete from kit_moments where kit_id=$1", [kitId]);
    let sort = 0;
    for (const r of rows) {
      await t.query("insert into kit_moments (kit_id,start_s,end_s,label,lyric,sort,kind,why,score) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [kitId, r.start, r.end, r.label, r.lyric, sort++, r.kind, r.why, r.score]);
    }
  });
}

/**
 * Song with real lyrics: the model chooses sections, code sets the edges. Start = the first section's first line (or
 * 0 for "from the very start"), minus lead_s inside the gap before it; end = the last section's last line plus tail_s
 * inside the gap after it (to the end of the video for the last section). Over the cap, trailing sections drop.
 */
/** Fixed music around a section clip (inside the gaps): the same edges on every run, whatever the model says. */
const LEAD_S = 1, TAIL_S = 2;

async function fromSections(db: Db, kitId: number, kit: { title: string; duration_s: number | null }, map: SongMap,
  energy: { window: number; lufs: Record<string, number> } | null, maxS: number,
  ask: <T>(system: string, user: string, schema: object) => Promise<Answer<T>>, words: W[]) {
  const S = map.sections;
  const total = kit.duration_s ?? S.at(-1)!.end + 5;
  const lufsAt = (a: number, b: number) => {
    if (!energy) return "";
    const v: number[] = [];
    for (let t = a; t < b; t += energy.window) { const x = energy.lufs[String(Math.floor(t / energy.window) * energy.window)]; if (x != null && x > -70) v.push(x); }
    return v.length ? ` ${(v.reduce((p, q) => p + q, 0) / v.length).toFixed(0)}LUFS` : "";
  };
  const sheet = [`before S0: ${mmss(0)}-${mmss(S[0].start)} instrumental${lufsAt(0, S[0].start)}`,
    ...S.map((x) => `S${x.id} ${x.kind} ${mmss(x.start)}-${mmss(x.end)} (${(x.end - x.start).toFixed(0)} s)${lufsAt(x.start, x.end)}\n  ${x.lines.map((l) => l.text).join(" / ")}`),
    `after S${S.length - 1}: ${mmss(S.at(-1)!.end)}-${mmss(total)} music to the end`].join("\n");
  const prompt = `Song: ${map.artist} - ${map.track} | video: ${kit.title} | length ${mmss(total)}\n\n${sheet}`;
  const answer = await ask<SectionPick>(SECTION_RUBRIC, prompt, SECTION_SCHEMA);

  const rows: Row[] = [];
  for (const m of answer.moments) {
    const from = Math.max(-1, Math.min(S.length - 1, m.from_section));
    let to = Math.max(Math.max(0, from), Math.min(S.length - 1, m.to_section));
    const cap = m.kind === "loop" ? 15 : maxS;
    const startOf = () => {
      if (from < 0) return 0;
      const room = S[from].start - (from > 0 ? S[from - 1].end + 0.1 : 0);
      return Math.max(0, S[from].start - Math.max(0, Math.min(LEAD_S, room)));
    };
    const endOf = (k: number) => {
      const next = k + 1 < S.length ? S[k + 1].start - 0.15 : total;
      return Math.min(next, S[k].end + TAIL_S, total);
    };
    const st = startOf();
    while (to > Math.max(0, from) && endOf(to) - st > cap) to--;
    let en = endOf(to);
    if (en - st > cap) {
      // one section is longer than the cap (a loop out of a long chorus): end after the last whole line that fits
      const fit = S[to].lines.filter((l) => l.end + 0.4 - st <= cap).at(-1);
      if (!fit) continue;
      en = fit.end + 0.4;
    }
    if (en - st < 7) continue;
    // last guard, on what is actually sung: an edge never falls inside a heard word (lyric line times are approximate)
    const inside = (t: number) => words.find((w) => w[1] < t - 0.02 && t + 0.02 < Math.min(w[2], w[1] + 1.5)); // a held note counts as sung up to 1.5 s
    let st2 = st;
    const ws = inside(st2);
    if (ws) st2 = Math.max(0, ws[1] - 0.01); // words are often back to back: cut right at the boundary
    const we = inside(en);
    if (we) {
      const after = Math.min(we[2], we[1] + 1.5) + 0.01;
      en = after - st2 <= cap && !inside(after) ? after : we[1] - 0.01;
    }
    if (en - st2 < 7) continue;
    const near = rows.some((r) => Math.abs(r.start - st2) < 1 && Math.abs(r.end - en) < 1);
    if (near) continue;
    const first = S[Math.max(0, from)].lines[0]?.text ?? "";
    rows.push({ start: Math.round(st2 * 100) / 100, end: Math.round(en * 100) / 100, label: m.label.trim().slice(0, 120),
      lyric: shortLine(first.split(/\s+/)), kind: ["intro", "chorus", "verse", "loop"].includes(m.kind) ? m.kind : "chorus",
      why: m.why.trim().slice(0, 300), score: Math.min(1, Math.max(0, m.score)) });
  }
  if (!rows.length) throw new AppError("AI_EMPTY", "The model returned no usable moments; try again");
  rows.sort((a, b) => a.start - b.start);
  await saveMoments(db, kitId, rows);
  return {
    moments: rows.length, firstPass: answer.moments.length, afterReview: answer.moments.length, model: answer.model, via: answer.via,
    reviewed: false, lyrics: `${map.source}: ${map.artist} - ${map.track} (match ${map.matchRate}, offset ${map.offset} s, ${S.length} sections)`,
    inputTokens: answer.inputTokens, outputTokens: answer.outputTokens, costUsd: answer.costUsd,
  };
}

interface Answer<T> { moments: T[]; model: string; via: "claude-code" | "api"; inputTokens: number; outputTokens: number; costUsd: number }

/** Claude Code in print mode: the user's Claude plan, no API key. Isolated: no tools, no user settings or hooks. */
async function viaClaudeCode<T>(system: string, prompt: string, schema: object): Promise<Answer<T>> {
  const bin = process.env.CLAUDE_BIN ?? path.join(os.homedir(), ".local", "bin", "claude");
  const args = ["-p", "--model", MODEL, "--output-format", "json", "--tools", "", "--setting-sources", "", "--no-session-persistence",
    "--system-prompt", system, "--json-schema", JSON.stringify(schema)];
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
  let d: { is_error?: boolean; result?: string; structured_output?: { moments?: T[] }; total_cost_usd?: number;
    usage?: { input_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number; output_tokens?: number } };
  try { d = JSON.parse(out); } catch { throw new AppError("AI_ERROR", "Claude Code returned something unreadable; try again"); }
  if (d.is_error) {
    const r = d.result ?? "";
    if (/log ?in|not logged|authenticat/i.test(r)) throw new AppError("AI_AUTH", "Claude Code is not signed in: run `claude` once and log in with your Claude account");
    if (/limit|usage/i.test(r)) throw new AppError("AI_LIMIT", `Your Claude plan's usage limit was reached: ${r.slice(0, 160)}`);
    throw new AppError("AI_ERROR", `Claude Code: ${r.slice(0, 200)}`);
  }
  const moments = d.structured_output?.moments ?? (() => { try { return (JSON.parse(d.result ?? "{}") as { moments?: T[] }).moments; } catch { return undefined; } })();
  if (!moments) throw new AppError("AI_EMPTY", "Claude returned no moments; try again");
  const u = d.usage ?? {};
  return {
    moments, model: MODEL, via: "claude-code", outputTokens: u.output_tokens ?? 0,
    inputTokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
    costUsd: 0, // covered by the Claude plan (Claude Code reports a list-price estimate, not a charge)
  };
}

/** Claude API with ANTHROPIC_API_KEY (Console account, billed per token). */
async function viaApi<T>(system: string, prompt: string, schema: object): Promise<Answer<T>> {
  const client = new Anthropic();
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    system,
    messages: [{ role: "user", content: prompt }],
    output_config: { effort: "high", format: { type: "json_schema", schema: schema as unknown as Record<string, unknown> } },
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
  const moments = (JSON.parse(text && "text" in text ? text.text : "{}") as { moments?: T[] }).moments ?? [];
  const [pin, pout] = PRICE[res.model] ?? [0, 0];
  return {
    moments, model: res.model, via: "api", inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens,
    costUsd: Math.round(((res.usage.input_tokens * pin + res.usage.output_tokens * pout) / 1e6) * 1000) / 1000,
  };
}

/** exported for tests */
export const __test = { toLines, snap, findSeq, endsThought, fixEnd, fixStart, phraseEnds, fixMusicEnd, fixMusicStart, snapMusic };
