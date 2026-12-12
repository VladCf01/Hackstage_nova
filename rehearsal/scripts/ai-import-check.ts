/* Imports the real AI clipper sample (ai-clipper/samples/antonia-dabravo) into a fresh in-memory PGlite and checks it.
   Run with `npm run ai-import-check`. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createDb } from "../src/db";
import { seedCore } from "../src/db/seed";
import { AppError } from "../src/lib/errors";
import { importAiManifest } from "../src/lib/ai-import";
import { listKits } from "../src/lib/material";
import { approveKit } from "../src/lib/clips";

const sample = (f: string) => JSON.parse(fs.readFileSync(path.join(process.cwd(), "..", "ai-clipper", "samples", "antonia-dabravo", f), "utf8"));
const code = async (p: Promise<unknown>) => { try { await p; return "NO_ERROR"; } catch (e) { if (e instanceof AppError) return e.code; throw e; } };

async function main() {
  const db = await createDb();
  await seedCore(db);
  const artist = (await db.one<{ id: number }>("select id from artists where slug='antonia'"))!;
  const fanKitsBefore = (await listKits(db, artist.id)).length;

  // 1. the rendered manifest (8 clips)
  const man = sample("manifest.json");
  const r = await importAiManifest(db, { artistId: artist.id, manifest: man, videoUrl: "/material/dabravo-82.mp4" });
  assert.equal(r.moments, man.clips.length);
  const kit = (await listKits(db, artist.id, { all: true })).find((k) => k.id === r.kit.id) as unknown as Record<string, unknown> & { moments: Record<string, unknown>[] };
  assert.equal(kit.status, "pending");
  assert.equal(kit.source, "ai");
  assert.equal(kit.kind, "bts"); // podcast -> bts
  assert.equal(kit.duration_s, Math.round(man.source.duration_s));
  const scores = kit.moments.map((m) => Number(m.ai_score));
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a), "moments sorted best first");
  assert.equal(kit.moments[0].label, kit.hook_label);
  assert.ok(kit.moments.every((m) => typeof m.ai_why === "string" && (m.ai_why as string).length > 0), "every moment keeps the AI reason");
  console.log(`[1] manifest.json: kit #${r.kit.id} pending, ${r.moments} moments, best "${kit.moments[0].label}" (${scores[0]})`);

  // 2. fans do not see it until the team approves
  assert.equal((await listKits(db, artist.id)).length, fanKitsBefore, "pending AI kit hidden from fans");
  await approveKit(db, r.kit.id);
  assert.equal((await listKits(db, artist.id)).length, fanKitsBefore + 1, "approved AI kit visible to fans");
  console.log("[2] hidden from fans while pending, visible after approve");

  // 3. the same manifest again is refused (double click), nothing written
  const kitsNow = (await db.one<{ n: number }>("select count(*)::int as n from kits"))!.n;
  assert.equal(await code(importAiManifest(db, { artistId: artist.id, manifest: man, videoUrl: "/material/dabravo-82.mp4" })), "ALREADY_IMPORTED");
  assert.equal((await db.one<{ n: number }>("select count(*)::int as n from kits"))!.n, kitsNow);
  console.log("[3] same manifest again: ALREADY_IMPORTED, nothing written");

  // 4. the automatic picks file (moments[] instead of clips[]) imports too (it has its own title)
  const auto = sample("moments-auto-claude.json");
  const r2 = await importAiManifest(db, { artistId: artist.id, manifest: JSON.stringify(auto), videoUrl: "/material/dabravo-82-auto.mp4" });
  assert.equal(r2.moments, auto.moments.length);
  console.log(`[4] moments-auto-claude.json (as text): ${r2.moments} moments`);

  // 5. bad input is refused and writes nothing
  const kitsBefore = (await db.one<{ n: number }>("select count(*)::int as n from kits"))!.n;
  assert.equal(await code(importAiManifest(db, { artistId: artist.id, manifest: "{not json", videoUrl: "/x.mp4" })), "BAD_MANIFEST");
  assert.equal(await code(importAiManifest(db, { artistId: artist.id, manifest: { source: {}, clips: [] }, videoUrl: "/x.mp4" })), "BAD_MANIFEST");
  assert.equal(await code(importAiManifest(db, { artistId: artist.id, manifest: { source: { duration_s: 100 }, clips: [{ label: "x", start: 50, end: 200 }] }, videoUrl: "/x.mp4" })), "BAD_MANIFEST");
  assert.equal(await code(importAiManifest(db, { artistId: artist.id, manifest: { clips: [{ label: "", start: 1, end: 9 }] }, videoUrl: "/x.mp4" })), "BAD_MANIFEST");
  assert.equal(await code(importAiManifest(db, { artistId: artist.id, manifest: man, videoUrl: " " })), "BAD_REQUEST");
  assert.equal((await db.one<{ n: number }>("select count(*)::int as n from kits"))!.n, kitsBefore, "nothing written");
  console.log("[5] bad JSON, empty, out of range, no label, no video: refused, nothing written");

  console.log("\nAI IMPORT CHECK PASSED");
}

main().catch((e) => { console.error("\nFAILED:", e); process.exit(1); });
