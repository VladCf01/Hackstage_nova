# Future ideas (parked)

Ideas we decided not to do now, so they don't get lost. Each has why it is parked and a rough size.
App = `rehearsal/`. Started 12 Dec 2026.

| Idea | What | Why parked | Size |
|---|---|---|---|
| **Staff page in Romanian** | Translate `/staff` (titles, table headers, buttons, messages, reset confirmations) to Romanian; dates with Romanian month names; numbers stay `12,100`; the "mocked" badges stay (text "mocked", "simulat" or both: to decide); errors in Romanian via the fan app's error texts. No behaviour change. | To discuss with the team first. | ~45 min |
| **RO / EN switch** | A language switch for the whole app (fan app + staff), texts in one dictionary. | Jurors and the label are Romanian; a switch on the staff page only would be half-done. Useful if the label shows it to partners abroad. | Staff only ~1 h; whole app a few hours |
| **"Simulare" panel** | Group the demo-only staff controls (simulate views, skip to day 7/28, start listening party, reset) in one collapsible panel. | Team chose to keep the controls where they are. | ~20 min |
| **Security** | Signed login cookie (now it is just the fan id, so anyone can pose as any fan), a staff password, `/api/dev/*` and staff routes closed outside local use, a real login code instead of `0000`. | Would touch login and the staff demo buttons right before the demo. Needed before any public link. | ~half a day |
| **`pg-check` script** | Several tests in `rehearsal/scripts/pg-check.ts` still expect the old points model (points for joining a room, listening parties and event codes; `TICKET_TAKEN`). It fails if run. | Not used by the app or the demo; needs a hosted Postgres that may be wiped to test it. | ~30 min + a test database |
| **Clean repo** | A separate repo with only the app (no research, no copyrighted footage), keeping its history. | Team works in this repo now; moving mid-contest costs time. Useful for a judge link or a public showcase. | ~10 min |
| **Chat moderation** | Staff can hide a chat message (and restore it): a `hidden_at` column (added at start-up, no reset), the fan chat skips hidden messages (gone from every phone within ~3 s, nothing deleted), a "Chat" section on the staff page with Hide / Restore, one more loop-test step. Later: automatic filtering. | Not what the product is judged on; "moderation is planned" is a fair answer for a prototype, and it touches the chat used in the demo. **Reconsider if the audience joins the chat from their phones during the pitch.** | ~45–60 min |
| **Live lobby** | The lobby loads once; fan count and points only update on reload. Make it refresh like the rooms (3 s). | Small; not needed for the demo. | ~5 min |
