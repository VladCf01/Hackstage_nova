import fs from "node:fs";
import path from "node:path";

/**
 * Real lyrics for a song kit, so the moment picker works from the song's actual structure instead of guessing it from
 * a sung-word transcript. Source: LRCLIB (lrclib.net, free and open, line-synced lyrics, no key). The match is cached
 * next to the kit's assets (<assets>.lyrics.json) so every later run is identical and offline. No match: null, and
 * the picker keeps its transcript-only path.
 *
 * Alignment: LRCLIB times follow the audio release; a music video often starts earlier or later, so one global
 * offset is found by matching each lyric line against the Whisper words around its time.
 */

type W = [string, number, number];
export interface LyricLine { text: string; start: number; end: number; matched: boolean }
export interface Section { id: number; kind: "chorus" | "verse" | "tag"; start: number; end: number; lines: LyricLine[]; repeat: number }
export interface SongMap { source: string; artist: string; track: string; offset: number; matchRate: number; lines: LyricLine[]; sections: Section[] }

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const toks = (s: string) => norm(s).split(" ").filter((t) => t.length > 1);

function parseLrc(lrc: string): { t: number; text: string }[] {
  const out: { t: number; text: string }[] = [];
  for (const row of lrc.split(/\r?\n/)) {
    const m = row.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (m) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text: m[3].trim() });
  }
  return out;
}

/** "marabou antonia", "Levitate, videoclipul oficial" -> search phrases for LRCLIB. */
function queries(title: string, artist: string): string[] {
  const clean = title.replace(/\(.*?\)|\[.*?\]/g, " ").replace(/videoclip(ul)?( oficial)?|official( music)? video|lyric video|live|audio/gi, " ")
    .replace(/[|·,]/g, " ").replace(/\b(copy|copie|v\d+|final|\d{1,2})\b/gi, " ").replace(/\s+/g, " ").trim();
  const noArtist = clean.replace(new RegExp(artist.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ").replace(/\s+/g, " ").trim();
  return [...new Set([`${noArtist} ${artist}`, clean, noArtist].filter((q) => q.length > 1))];
}

async function lrclib(title: string, artist: string, durationS: number | null): Promise<{ artist: string; track: string; lrc: string } | null> {
  for (const q of queries(title, artist)) {
    const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
      headers: { "user-agent": "nova-clip-studio (hackathon demo)" }, signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    if (!res?.ok) continue;
    const hits = (await res.json()) as { artistName: string; trackName: string; duration: number; syncedLyrics: string | null }[];
    const a = norm(artist);
    const good = hits.filter((h) => h.syncedLyrics && norm(h.artistName).includes(a.split(" ")[0]));
    if (!good.length) continue;
    // the release whose length is closest to the video's (a music video runs a little longer)
    good.sort((x, y) => Math.abs(x.duration - (durationS ?? x.duration)) - Math.abs(y.duration - (durationS ?? y.duration)));
    const h = good[0];
    if (durationS && Math.abs(h.duration - durationS) > 75) continue;
    return { artist: h.artistName, track: h.trackName, lrc: h.syncedLyrics! };
  }
  return null;
}

/** Best single offset (video time = lyric time + offset), by how many lyric words Whisper heard near their time. */
function align(rows: { t: number; text: string }[], words: W[]) {
  const wt = words.map((w) => ({ k: norm(w[0]), t: w[1], e: w[2] }));
  const score = (off: number) => {
    let hit = 0, all = 0;
    for (const r of rows) {
      const want = toks(r.text);
      if (!want.length) continue;
      all += want.length;
      const near = new Set(wt.filter((w) => w.t >= r.t + off - 1 && w.t <= r.t + off + 5).map((w) => w.k));
      hit += want.filter((x) => near.has(x)).length;
    }
    return all ? hit / all : 0;
  };
  let best = 0, bestS = -1;
  for (let off = -30; off <= 60; off += 0.25) { const s = score(off); if (s > bestS) { bestS = s; best = off; } }
  // fine offset: the median gap between each line's time and the first word Whisper heard from that line
  const gaps: number[] = [];
  for (const r of rows) {
    const first = toks(r.text)[0];
    if (!first) continue;
    const w = wt.find((x) => x.k === first && x.t >= r.t + best - 2.5 && x.t <= r.t + best + 2.5);
    if (w) gaps.push(w.t - r.t);
  }
  if (gaps.length >= 4) { gaps.sort((x, y) => x - y); best = gaps[Math.floor(gaps.length / 2)]; }
  return { offset: Math.round(best * 100) / 100, rate: bestS };
}

/** Lines with times on the video: start from the lyric time, end at the last Whisper word of the line (else before the next line). */
function timedLines(rows: { t: number; text: string }[], words: W[], offset: number, total: number): LyricLine[] {
  const sung = rows.filter((r) => r.text);
  // a line starts when its first word is actually heard: the lyric times are per line and a singer often comes in a
  // little early, so a clip cut at the lyric time would clip that first word ("Follow" -> "llow")
  const starts = sung.map((r) => {
    const t = Math.max(0, r.t + offset);
    const first = toks(r.text)[0];
    const same = first ? words.find((w) => norm(w[0]) === first && w[1] >= t - 0.8 && w[1] <= t + 0.8) : undefined;
    const any = words.find((w) => w[1] >= t - 0.5 && w[1] <= t + 0.5);
    const heard = same?.[1] ?? any?.[1];
    return heard != null ? Math.min(t, heard) : t;
  });
  return sung.map((r, i) => {
    const start = starts[i];
    // the last line: whatever follows is the outro, not this line (cap it at a sung line's length)
    const nextT = i + 1 < sung.length ? starts[i + 1] : Math.min(total, start + 7);
    const want = new Set(toks(r.text));
    // every word sung in the line's window counts for its end (a misheard word is still sung), matched ones for the flag
    const heard = words.filter((w) => w[1] >= start - 0.05 && w[1] < nextT - 0.05);
    const mine = heard.filter((w) => want.has(norm(w[0])));
    const last = heard.at(-1);
    const lastHeard = last ? Math.min(last[2], last[1] + 0.8) : null;
    const guess = start + Math.min(nextT - start, 0.32 * Math.max(3, r.text.split(/\s+/).length) + 0.4);
    const end = Math.min(nextT - 0.05, Math.max(start + 0.8, lastHeard ?? guess));
    return { text: r.text, start, end, matched: mine.length > 0 };
  });
}

/** Chorus = lines whose text comes back; sections = runs of chorus or non-chorus lines, split on long instrumental gaps. */
function sectionsOf(lines: LyricLine[]): Section[] {
  const key = lines.map((l) => norm(l.text));
  const sim = (a: string, b: string) => {
    const A = new Set(a.split(" ")), B = new Set(b.split(" "));
    const inter = [...A].filter((x) => B.has(x)).length;
    return inter / Math.max(1, Math.min(A.size, B.size));
  };
  const repeats = key.map((k, i) => key.filter((o, j) => j !== i && Math.abs(i - j) > 1 && sim(k, o) >= 0.75).length);
  const isChorus = repeats.map((r) => r >= 1);
  const out: Section[] = [];
  lines.forEach((l, i) => {
    const kind = isChorus[i] ? "chorus" : "verse";
    const prev = out[out.length - 1];
    const gap = prev ? l.start - prev.end : 0;
    if (prev && prev.kind === kind && gap < 4) { prev.lines.push(l); prev.end = l.end; prev.repeat = Math.max(prev.repeat, repeats[i]); }
    else out.push({ id: out.length, kind, start: l.start, end: l.end, lines: [l], repeat: repeats[i] });
  });
  // a one-line "chorus" stuck inside a verse is usually an echo: fold it into its neighbours
  for (let i = out.length - 2; i > 0; i--) {
    const s = out[i];
    if (s.kind === "chorus" && s.lines.length === 1 && out[i - 1].kind === "verse" && out[i + 1].kind === "verse") {
      out[i - 1].lines.push(...s.lines, ...out[i + 1].lines); out[i - 1].end = out[i + 1].end; out.splice(i, 2);
    }
  }
  // a chorus block often holds the chorus twice plus short tags ("Ma, Marabou"): split it at every new start of the
  // chorus (a line like the song's chorus opening), so each section is one chorus and a clip can be one chorus long
  const firstChorus = out.find((x) => x.kind === "chorus" && x.lines.length >= 3);
  const split: Section[] = [];
  for (const sec of out) {
    if (sec.kind !== "chorus" || !firstChorus) { split.push(sec); continue; }
    const head = norm(firstChorus.lines[0].text);
    let cur: LyricLine[] = [];
    const flush = () => {
      if (!cur.length) return;
      const isChorus = sim(norm(cur[0].text), head) >= 0.75 && cur.length >= 2;
      split.push({ id: 0, kind: isChorus ? "chorus" : "tag", start: cur[0].start, end: cur.at(-1)!.end, lines: cur, repeat: sec.repeat });
      cur = [];
    };
    sec.lines.forEach((l, j) => {
      if (j > 0 && sim(norm(l.text), head) >= 0.75) flush();
      cur.push(l);
    });
    flush();
  }
  // a long chorus is often two halves that close on the same line ("So tonight I'll dream about Marabou"): split
  // after that closing line too, so a short clip can be one half and a full one both halves
  const halves: Section[] = [];
  for (const sec of split) {
    if (sec.kind !== "chorus" || sec.end - sec.start < 26 || sec.lines.length < 6) { halves.push(sec); continue; }
    const close = norm(sec.lines.at(-1)!.text);
    let cur: LyricLine[] = [];
    sec.lines.forEach((l, j) => {
      cur.push(l);
      const isClose = sim(norm(l.text), close) >= 0.75 && j >= 2 && j < sec.lines.length - 2;
      if (isClose) { halves.push({ ...sec, start: cur[0].start, end: l.end, lines: cur }); cur = []; }
    });
    if (cur.length) halves.push({ ...sec, start: cur[0].start, end: cur.at(-1)!.end, lines: cur });
  }
  halves.forEach((x, i) => { x.id = i; });
  return halves;
}

/**
 * Caption words from the real lyrics: every lyric word, timed by the Whisper word it matches inside its line (in
 * order), the rest spread evenly between their matched neighbours. Fixes what Whisper mishears, above all the lines
 * that are not in English ("Rue de Rivoli", not "Hootsa Hivoli").
 */
function lyricWords(lines: LyricLine[], words: W[]): W[] {
  const out: W[] = [];
  for (const l of lines) {
    const lw = l.text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    if (!lw.length) continue;
    const heard = words.filter((w) => w[1] >= l.start - 0.4 && w[1] < l.end + 0.2);
    const t: (number | null)[] = lw.map(() => null), e: (number | null)[] = lw.map(() => null);
    let j = 0;
    lw.forEach((x, i) => {
      const k = norm(x);
      if (!k) return;
      for (let h = j; h < heard.length && h < j + 4; h++) {
        if (norm(heard[h][0]) === k) { t[i] = heard[h][1]; e[i] = Math.min(heard[h][2], heard[h][1] + 0.8); j = h + 1; break; }
      }
    });
    // anchors: the line's own start and end, then fill the gaps evenly
    const at = [l.start, ...t.map((x) => x), l.end];
    for (let i = 1; i <= lw.length; i++) {
      if (at[i] != null) continue;
      let n = i; while (at[n] == null) n++;
      const p = at[i - 1]!, q = at[n]!, steps = n - i + 1;
      for (let k = i; k < n; k++) at[k] = p + ((q - p) * (k - i + 1)) / steps;
    }
    lw.forEach((x, i) => {
      const st = Math.max(l.start, at[i + 1]!);
      const next = i + 1 < lw.length ? at[i + 2]! : l.end;
      const en = e[i] != null ? Math.min(e[i]!, Math.max(st + 0.08, next)) : Math.max(st + 0.08, next);
      out.push([x, Math.round(st * 100) / 100, Math.round(Math.max(st + 0.08, en) * 100) / 100]);
    });
  }
  return out;
}

/** A song's caption words: the real lyrics when found, else the Whisper words (always written, so the player never asks for a missing file). */
function writeCaptions(assets: string, w: W[]) {
  try { fs.writeFileSync(/*turbopackIgnore: true*/ path.join(process.cwd(), "public", `${assets}.captions.json`), JSON.stringify(w)); } catch { /* read-only host */ }
}

export async function songMap(assets: string, title: string, artist: string, durationS: number | null, words: W[]): Promise<SongMap | null> {
  const map = await findSongMap(assets, title, artist, durationS, words);
  if (!map) writeCaptions(assets, words);
  return map;
}

async function findSongMap(assets: string, title: string, artist: string, durationS: number | null, words: W[]): Promise<SongMap | null> {
  const cache = path.join(process.cwd(), "public", `${assets}.lyrics.json`);
  let found: { source: string; artist: string; track: string; lrc: string } | null = null;
  if (fs.existsSync(/*turbopackIgnore: true*/ cache)) {
    found = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ cache, "utf8"));
    if (!found?.lrc) return null; // a cached miss
  } else {
    const hit = await lrclib(title, artist, durationS).catch(() => null);
    found = hit ? { source: "lrclib", ...hit } : null;
    try { fs.writeFileSync(/*turbopackIgnore: true*/ cache, JSON.stringify(found ?? { source: "lrclib", miss: true })); } catch { /* read-only host */ }
    if (!found) return null;
  }
  const rows = parseLrc(found.lrc);
  if (rows.filter((r) => r.text).length < 6) return null;
  const { offset, rate } = align(rows, words);
  if (rate < 0.25) return null; // the lyrics do not match what is sung: not this song, or a different version
  const total = durationS ?? words.at(-1)?.[2] ?? 0;
  const lines = timedLines(rows, words, offset, total);
  writeCaptions(assets, lyricWords(lines, words)); // the player reads this for a song (components/fan/kitAssets)
  return { source: found.source, artist: found.artist, track: found.track, offset, matchRate: Math.round(rate * 100) / 100, lines, sections: sectionsOf(lines) };
}

export const __test = { parseLrc, queries, align, sectionsOf };
