/* Acceptance test: the whole fan loop against a fresh in-memory PGlite. Run with `npm run loop`. */
import { createDb } from "../src/db";
import { seedCore } from "../src/db/seed";
import { runLoop } from "./loop-steps";

async function main() {
  const db = await createDb(); // in memory
  await seedCore(db); // schema + rules + content, no demo fans
  await runLoop(db);
}

main().catch((e) => {
  console.error("\nFAILED:", e);
  process.exit(1);
});
