# Nova: aplicația

Next.js 16 (App Router), TypeScript, Tailwind v4. Datele sunt SQL simplu: PGlite local, Postgres când e setat `DATABASE_URL`. Logica stă în `src/lib/`, schema în `src/db/schema.sql`, datele demo în `src/db/seed.ts`.

```bash
npm install
cp .env.example .env.local   # STAFF_SESSION_SECRET = orice text lung
npm run dev                  # http://localhost:3000
npm run loop                 # testul de acceptanță, 31 de pași
```

Fanii: `/antonia`. Labelul: `/global` (material și aprobări), `/label`, `/staff`.

Prezentarea proiectului: [README-ul din rădăcină](../README.md).
