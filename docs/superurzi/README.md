# Superurzi: documents

| File | What it is |
|---|---|
| `Superurzi-where-we-are.pdf` | The 3-page team summary (11 Dec): the idea, the figures behind it, how it works, what is built, what is open. **Start here.** |
| `REBUILD-KIT.md` | How to rebuild the app: build order, prompts, tables, routes, loop test, seed content, what went wrong. Current as of 12 Dec. |
| `SUPERURZI-CLIPPING-PLAYBOOK.md` | Pipeline for transcribing, picking moments and rendering 9:16 clips with karaoke captions. Not wired into the app yet. |
| `SYNTHESIS.md` | The research (28 Nov) pulled into one document, every claim tagged by how solid it is. |
| `Superurzi-idea-doc.pdf`, `Superurzi-backend-handoff.pdf`, `Superurzi-in-short.pdf` | Earlier team docs. **Out of date:** they still describe the old "pay or earn" model, not the split model (paid room + Clip Studio as the only source of points). |
| `HACKSTAGE-feature-longlist.pdf` | The 64-feature longlist from 28 Nov. |

## The app (`/rehearsal`)

Next.js 16 + PGlite. `npm install`, then `npm run dev -- -p 3200`; acceptance test `npm run loop` (27 steps).
Fan app at `/antonia`, staff page at `/staff`. Demo login: `+40700001000`, code `0000`.

Left out of the repo:
- `public/material/concert-galaxia.mp4`: the full Galaxia concert (689 MB, over GitHub's 100 MB limit). Ask Tudor for the file and put it back in `public/material/`.
- `.env*` files (database credentials), `node_modules`, `.next`, the local database.

The music video and concert footage are for the internal demo only; don't publish them.
