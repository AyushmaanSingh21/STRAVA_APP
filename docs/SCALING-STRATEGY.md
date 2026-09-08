# SCALING STRATEGY — reliability, performance & architecture

> Status: plan, not yet executed. Companion to `PHASE-2-PLAN.md` (Workstream C, §4)
> and `PHASE-2-CIRCLES.md` (§7 rate limits). Read those first for feature context.
> Rule of this doc: **boring, shippable, measured.** Solo-dev scale — nothing here
> needs a DevOps team, and every phase ends in a deployable repo.

## 0. Measured baseline (2026-09-08, don't optimize on vibes)

| Area | Measurement | Verdict |
|---|---|---|
| Frontend bundle | `dist` JS **1.09 MB** (326 KB gzip), single chunk, zero lazy routes (`App.tsx`) | 🔴 biggest user-facing win available |
| Public assets | **~43 MB**: hero PNG 9.25 MB, 5 animal PNGs 6.4–7.2 MB each, MP3 3.85 MB (`frontend/public`) | 🔴 every visitor downloads this |
| Backend dashboard | `Dashboard.tsx` ~2,355 lines, hand-rolled fetching | 🟡 works, but risky to touch |
| Data fetching | React Query provider mounted, **zero** `useQuery` usage — every page hand-rolls `useEffect` fetch | 🟡 free caching/dedupe sitting unused |
| API hardening | Open `cors()`, no rate limiting, no security headers (`vercel.json` = rewrites only), no error middleware, no request timeouts | 🔴 |
| Secrets | `.env` files correctly **untracked** ✅ — but `VITE_STRAVA_CLIENT_SECRET` ships **inside the public JS bundle** (`stravaAuth.js:16`) | 🔴 |
| DB | Circles models have proper indexes ✅ (`MonthlyStat` unique `(stravaId,month)`); `User` has `stravaId` unique only; no other indexes | 🟢 mostly fine |
| Strava quota | 200 req / 15 min, ~2,000 / day per app. Current design: Strava calls happen **client-side with each user's own token**; server does 1 verify-call per write | 🟢 architecture is quota-safe by construction |
| Lockfiles | `frontend/` has **both** `bun.lockb` and `package-lock.json` | 🟡 pick one |
| Observability | `GET /health` returns `{ok:true}` without checking Mongo; no error tracking, no client error boundary | 🟡 flying blind in prod |

Good news first: the two hardest scaling decisions are **already right**. Aggregates-not-activities
means DB rows stay tiny forever (~12 `MonthlyStat` docs per user per year — 10k users is 120k small
docs, nothing). And per-user client-side Strava reads mean our quota scales with users instead of
against a single app key. Everything below protects those wins.

## 1. Principles

1. **Reliability before performance.** A fast 500 error is still a 500. Order: don't crash →
   fail loudly and clearly → then go faster.
2. **Cache at the cheapest layer.** React Query (client) before server caches before new infra.
   No Redis until a measured p95 says so — likely never at this scale.
3. **One canonical way.** One env var for the API URL (`VITE_API_URL`), one data-fetching
   pattern (React Query), one validation pattern (the manual guards in `routes/stats.js` /
   `routes/circles.js` — extract, don't replace).
4. **Every phase ships.** No "migration sprints." Each item below is a small commit that can
   deploy alone on a weeknight.

## 2. Reliability — backend (do first, ~2 evenings)

- **Boot validation + graceful shutdown** (`server.js`): `require` `MONGODB_URI` at boot with a
  loud exit when missing; handle `SIGTERM` (close server, then mongoose) so Render deploys don't
  drop in-flight syncs. Today a missing env logs and serves dead.
- **Central error middleware**: 404 handler + 4-arg error handler returning JSON `{ error }`,
  stack traces only when `NODE_ENV !== 'production'`. Every current `catch` keeps working;
  unhandled paths stop returning Express's HTML error pages to the app.
- **Health with teeth**: `GET /health` → `{ ok, db: 'up'|'down', uptimeSec }` via a cheap
  `mongoose.connection.db.admin().ping()`. Render health checks + any uptime monitor key off this.
- **Lock down CORS**: `cors({ origin: [process.env.FRONTEND_URL, 'http://localhost:8080'] })`.
  Credentials aren't used yet, so keep `credentials: false` explicitly.
- **Rate limiting without new philosophy**: add `express-rate-limit` (one dep) — 60 req/min/IP on
  `/stats` + `/circles`, 10/min on `/api/roast/*` (Gemini costs money per call). Sync-on-visit
  must survive double-clicks, not abuse.
- **Timeouts**: `axios` calls already use `timeout: 8000` in auth middleware — extend the same to
  `roastController.js` Strava/Gemini calls so one slow upstream can't hold event-loop threads.
- **Response compression**: one line (`compression` middleware) — JSON leaderboards shrink ~70%.
- **Finish validation coverage**: `routes/roast.js` and `/api/users/*` get the same manual
  shape-checks the Circles routes already have (required fields, types, caps). Extract shared
  guards into `utils/validate.js` when the third copy appears — not before.

## 3. Reliability — frontend (~1 evening)

- **Error boundaries**: one `components/ErrorBoundary.tsx` at the router level + one around each
  lazy route. Today a single render throw (bad Strava payload shape) blanks the whole app.
- **Fail-loud API config**: single `lib/apiConfig.ts` exporting `API_URL` that **throws in prod
  builds** when `VITE_API_URL` is unset. Kills the silent `http://localhost:5000` fallback
  (`roastAPI.ts:3`, `stravaAuth.js:116`, `Cards.tsx:42`, `dumpAPI.ts`) that guarantees confusion
  on every fresh deploy. Standardize on `VITE_API_URL` everywhere.
- **No silent writes**: the Recap sync-status line ("✓ synced / ⚠ failed") is the pattern —
  extend to circle join/create (already surfaced via notices ✅).
- **Kill the PII debug surface**: remove the `/data-test` route + its ~29 console logs
  (`PLAN.md` §2, still open). Add ESLint `no-console` (warn, allow `warn`/`error`), extend lint
  to `*.{js,jsx}`, re-enable `no-unused-vars`, add `tsc -b` to `build`.

## 4. Performance — frontend (biggest visible win, ~2 evenings)

Target: initial JS **< 400 KB gzip** (from 326 KB… wait, we're already 326 KB gzip — target
**< 250 KB gzip initial** with lazy routes), LCP hero image < 300 KB.

- **Route-level code splitting**: `React.lazy()` for Wrap / Dashboard / Cards / Roast / Recap /
  Circles / CircleBoard (each imports Leaflet, GSAP, or html2canvas — none needed on first paint).
  This alone should roughly halve the initial download. Add `Suspense` fallbacks reusing the
  existing loading copy.
- **Vendor chunking**: `build.rollupOptions.output.manualChunks` — `react`, `leaflet`, `gsap`
  each get their own hashed chunk so app edits don't invalidate the world on every deploy.
- **Images — the 43 MB problem**: convert hero + 5 animal PNGs to WebP/AVIF at display size
  (they render at ≤260 px; shipping 7 MB files is ~25× waste). Target < 300 KB each, keep PNG
  fallback. Lazy-load below-fold images (`loading="lazy"` — already done on Recap/Cards ✅,
  extend to Dashboard). The MP3: stream on demand, never preload.
- **Adopt the React Query that's already installed**: `useAthlete`, `useActivitiesRange`,
  `useLeaderboard(code, month, metric)` with `staleTime: 5 min`. Kills duplicate fetches
  (today Recap + teaser + board each refetch independently), gives background refetch and
  request dedupe free. Migrate Recap + Circles first; Wrap/Dashboard opportunistically.
- **Prefetch on intent**: `onMouseEnter` on month-stepper / circle links prefetches the next
  query — one line per link with RQ's `prefetchQuery`, feels instant.
- **Audit dead code**: ~45 `components/ui/*` shadcn files, most unused; unused deps
  (`recharts`, `embla`, `react-day-picker`, `react-hook-form`, `zod`, radix extras per `PLAN.md`
  §3.1). Delete in one `chore:` commit — tree-shaking can't remove imports that exist.

## 5. Performance — backend & data (mostly "don't break what's working")

- **Keep reads lean**: Circles reads already use `.lean()` ✅ — extend to roast/user reads.
  Project only needed fields on hot paths (never send full athlete blobs to the board).
- **No server cache yet — by decision**: leaderboard reads are indexed `_id`-style lookups
  (find members → `$in` stats), milliseconds at this scale. If a month goes viral, the fix is
  `Cache-Control: private, max-age=30` on the leaderboard GET (per-user data must never be
  shared-cacheable) — one line, only when measured.
- ** Strava quota math (write it down so nobody "optimizes" into danger)**:
  per board view today = 0 Strava calls. Per sync = 1 verify call. A 50-member circle opening
  the board = 50 cheap Mongo reads, 0 Strava hits. **Any proposal adding per-viewer Strava
  calls must be rejected on sight.**
- **DB growth**: ~12 small docs/user/year in `monthlystats`. At 10k users ≈ 120k docs, single-digit
  MB. No TTL, no archiving, no sharding conversations until 100k users. Atlas free tier (512 MB)
  holds years of this.
- **Backups**: Atlas free-tier automated backups stay ON; document the restore click-path once.
  The data is re-derivable from Strava anyway (nice property — say it in the runbook).

## 6. Security as a scaling requirement

Scale makes you a target; fix these before any growth push, not after:

1. **`VITE_STRAVA_CLIENT_SECRET` in the public bundle** — anyone can extract it today. Short-term:
   move refresh/token-exchange for *sync writes* behind the existing `verifyStravaToken` pattern
   is already done ✅; long-term the full server-session migration (`PLAN.md` Phase 1) stays the
   north star. At minimum rotate the secret and scope what's exposed.
2. **Security headers** in `vercel.json`: CSP (careful: allow Strava/TMDB/Unsplash image hosts,
   Google Fonts), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
   `Referrer-Policy: strict-origin-when-cross-origin`. CSP alone neuters most XSS fallout from
   the `localStorage` token era.
3. **Log redaction**: tokens, `Authorization` headers, and full athlete payloads never hit logs.
   The roast token `console.log` is already deleted ✅ — add an ESLint `no-console` guard so it
   can't return.
4. **Input discipline**: every new endpoint copies the Circles validation shape (regex for enums,
   numeric ranges, string length caps) — injection and garbage-in are the same bug at scale.

## 7. Observability (know before users tell you, ~1 evening)

- **Backend**: replace`, scattered `console.log` with a 10-line `utils/logger.js`
  (`info/warn/error`, timestamped, `LOG_LEVEL` env). Free Render logs become greppable.
- **Uptime**: Render + Vercel have built-in checks; add one free external pinger (e.g. Better
  Uptime free tier) against `/health` — cold-start sleeps on Render free tier look like outages
  otherwise (see §8).
- **Client errors**: Sentry free tier (or even a `/api/client-errors` collector writing capped
  docs) — the ErrorBoundary (§3) reports here instead of dying silently.
- **One dashboard**: p95 leaderboard latency (log line with duration ms on the leaderboard
  route — 5 lines), sync success/fail counts, Strava 401 rate (token-rot early warning).
  No APM vendor until these three numbers say so.

## 8. Deploy, environments & CI (~1 evening, highest leverage per hour)

- **Pin the topology** (already decided, write it in README): Vercel → repo, Root `frontend`,
  Build `vite build`, Output `dist`. Render → repo, Root `backend`, Build `npm install`,
  Start `node src/server.js`. Then archive the old repos so nobody deploys stale code.
- **Environments**: `production` (Vercel prod + Render prod + Atlas prod) vs `preview`
  (Vercel previews + Render preview pointing at Atlas **dev** cluster). The dev-dump endpoint
  (`/api/dev/dump`) must 404 in production — gate on `NODE_ENV` (already ✅) and add a test
  asserting it.
- **CI on every PR** (GitHub Actions, ~20 lines): `npm ci` → `tsc --noEmit` → esbuild-run the
  `runFilter` tests → `vite build` → backend `node -e require(server routes)`. The run-only
  regression and the Circles smoke test become permanent guards here.
- **Single lockfile**: delete `frontend/bun.lockb` (npm is canonical — `package-lock.json`
  everywhere), keep `skills-lock.json` (unrelated tooling).
- **Cold starts**: Render free tier sleeps after inactivity (~30–60 s first hit). Mitigations in
  order: external pinger (§7) keeps it warm-ish; the Recap/Board loading skeletons already cover
  the wait honestly; pay $7/mo for always-on only when the pinger graph says users hit cold
  starts weekly.
- **Node version pin**: add `.nvmrc` + `engines` in both `package.json`s (prod runs what you tested).

## 9. Cost ceiling (so scaling never surprises you)

| Service | Free tier | When to pay | Signal |
|---|---|---|---|
| Vercel (frontend) | 100 GB bandwidth/mo | basically never at this scale | bandwidth alerts |
| Render (backend) | sleeps; 750 h/mo | $7/mo always-on | weekly cold-start complaints |
| Atlas Mongo | 512 MB | $9/mo M10 | >400 MB or need PITR |
| Gemini roast | free quota → cap spend | per-day budget alert | 429s or bill |
| Sentry/Uptime | free tiers | — | — |

Realistic 0–10k-user cost: **$0–16/mo.** Nothing here needs funding.

## 10. Roadmap (each line = one shippable commit/PR)

**Phase A — stop flying blind (this week)**
1. `chore: single lockfile, .nvmrc, engines` — 30 min
2. `feat(security): vercel headers + fail-loud API_URL + no-console lint` — 1 eve
3. `feat(backend): error middleware, boot validation, deep health, logger` — 1 eve
4. `feat(frontend): error boundaries + /data-test removal` — 1 eve
5. `ci: github actions (tsc, runFilter tests, build, route load)` — 1 eve
6. Accept: fresh clone → green CI; missing env → loud boot error; unknown route → JSON 404

**Phase B — go fast (next)**
7. `perf: route-level lazy + vendor chunks` — 1 eve → initial JS ≈ halves
8. `perf: webp/avif images, lazy below-fold, mp3 on demand` — 1 eve → LCP fixed
9. `refactor: react-query for recap/circles + prefetch on intent` — 1–2 eves
10. `chore: dead ui/* + unused deps purge` — 1 eve
11. Accept: Lighthouse performance ≥ 85 on /recap; board p95 < 300 ms (server log line)

**Phase C — harden (later, on signal)**
12. Rate limits + compression + CORS lockdown (the day after first abuse log, not before)
13. Sentry + uptime pinger (first time users report something you didn't see first)
14. Always-on Render (first weekly cold-start complaint)
15. Server-session OAuth (`PLAN.md` Phase 1) — the quarter you push growth, not before

## 11. Explicit non-goals (say no to these until 100k users)

Microservices · Kubernetes/Docker in prod · Redis/Memcached · WebSockets for the board
(polling with RQ `refetchInterval` is fine) · GraphQL · multi-region · sharding ·
event streaming/Kafka · service mesh · rewriting Express in anything. The monolith +
Atlas + Vercel/Render carries this product to 100k users. Complexity is the only thing
here that can actually kill the project — treat every new infra piece as guilty until
a metric proves it innocent.
