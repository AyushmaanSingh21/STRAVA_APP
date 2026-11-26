# PHASE-2-PLAN — UI Redesign completion + Circles + Correctness + Architecture

> Branch: `ui-redesign` in monorepo `STRAVA_APP/` (`frontend/` + `backend/` + `docs/`).
> Base: clean import from `strava-frontend@ff2adb7` + `strava-backend@ea17dc0`.
> This doc is the single build plan for Phase 2. It absorbs:
> - `docs/PHASE-2-CIRCLES.md` (Circles design — still authoritative for leaderboard data flow),
> - `docs/PLAN.md` Phase 2/3 items that are still open (debug-log stripping, lint/TS hardening, Wrap reuse).
> `PLAN.md` Phase 1 (server-side OAuth sessions) is explicitly **deferred** — Phase 2 ships on the
> lightweight token-verify pattern from `PHASE-2-CIRCLES.md` §2 (no session system).

## 0. Goals (the 4 workstreams)

1. **New features:** Leaderboard (Circles) + Monthly Recap (+ Weekly Recap as stretch).
2. **Correctness fix:** site targets **running** — all stats must exclude Walk/Ride/etc.
3. **Scalability / reliability / architecture:** small, shippable hardening on both ends.
4. **UI polish:** small additions, animations, loading/empty/error states, mobile-first.

Non-goals (deferred to Phase 3+): push/email nudges, real-time updates, background token refresh,
seeding Circles from Strava clubs, full server-session OAuth migration, head-to-head challenges,
goals/badges system.

---

## 1. Current-state findings (verified 2026-09-08)

### 1.1 Run-filter bug — confirmed, frontend-wide

Backend roast analysis already does it right:
`backend/src/controllers/roastController.js:72` filters `a.type === 'Run'` before every aggregate.

Frontend does **not**. Totals include every Strava activity type (Walk, Ride, Hike, Swim…):

| Location | What it computes | Bug |
|---|---|---|
| `frontend/src/utils/dataProcessor.js:10-25` | `calculateTotalDistance`, `calculateTotalTime` | sum **all** activities, no type filter |
| `frontend/src/utils/dataProcessor.js:79-107` | `getMonthlyStats` | buckets **all** activities |
| `frontend/src/pages/Wrap.tsx:59-83` (`useWrapStats`) | `totalKm`, `totalMinutes`, `calories`, `elevation`, `monthMap`, `runDates`, `weeks` | computed over `activities` (all); only `fastest`/`topLongestRuns`/`firstRun` filter to `Run` |
| `frontend/src/pages/Dashboard.tsx:62,183-184` | animal `weeklyDist`, `totalDistance`, `totalTime` | via unfiltered helpers; `firstRun`/`topLongestRuns` (`:79,:85`) filter correctly |
| `frontend/src/pages/Cards.tsx:79,94,111-125,140-147` | `totalDistance/Time/Minutes/Calories`, morning/evening genre split | unfiltered; only fastest/longest (`:129,:135`) filter |
| `frontend/src/pages/DataTest.jsx:199-200,229-230` | debug totals | unfiltered (also PII-dumping — see §4) |

`getAveragePace` (`dataProcessor.js:32-41`) and `findPersonalRecords` (`:48-72`) already filter to
`Run` — so pace cards look right while distance/time/calorie cards are inflated. That matches the
user report exactly.

Strava `type` values in the wild include `Run`, `TrailRun`, `VirtualRun`, `Walk`, `Hike`, `Ride`,
`VirtualRide`, `Swim`, `Workout`, etc. Current code uses strict `=== "Run"` where it filters at all.
**Decision needed (§6.1):** canonical set should almost certainly be
`RUN_TYPES = ["Run", "TrailRun", "VirtualRun"]`, not bare `"Run"`.

### 1.2 Recap / Wrap today

- `Wrap.tsx:24-53` (`useWrapData`) hardcodes `getAllActivities(2025)`; `useWrapStats`/`useBadges` assume
  a full year; card 9 renders a 12-month pixel grid; finale card is 2025→2026 copy.
- `stravaAPI.js:74-106` (`getAllActivities(year)`) paginates `after/before` for one calendar year only.
  No month/week range fetcher exists.
- `Hub.tsx:21-59` already reserves tiles for **Monthly Recap** (`soon`) and **Leaderboard** (`soon`);
  Yearly Wrap / Roast / My Card are live. Wiring the two `soon` tiles is the visible Phase 2 payoff.
- `mockData.ts` generates **Run-only** 2025 activities — good for Wrap dev, but Monthly/Weekly views
  need mock coverage for arbitrary months/weeks (currently always "2025 full year").

### 1.3 Leaderboard today

Nothing exists yet except the Hub tile placeholder and `PHASE-2-CIRCLES.md` design. Backend has no
`MonthlyStat`/`Circle`/`CircleMember` models and no `/stats` or `/circles` routes — only
`POST /api/users/track`, `GET /api/users/count` (`backend/src/server.js:23-61`), `/api/roast/*`,
`/api/proxy/image`. `User` model (`backend/src/models/User.js`) holds identity only.

### 1.4 Architecture gaps (small, fixable in Phase 2 scope)

- Backend: single `server.js` with inline route handlers, open `cors()`, no validation, no error
  middleware, no rate limiting, no indexes beyond `stravaId` unique, `console.log` in hot paths,
  Mongo connect failure only logs (process keeps serving dead).
- Frontend: `QueryClientProvider` exists (`App.tsx:21`) with **zero** `useQuery` usage — every page
  hand-rolls `useEffect` fetches; no shared `useStravaData` hook; `Dashboard.tsx` is ~2.3k lines;
  `VITE_BACKEND_URL` falls back silently to `http://localhost:5000` (`roastAPI.ts:3`,
  `stravaAuth.js:116`, `Cards.tsx:42`); ESLint covers only `*.{ts,tsx}` with `no-unused-vars` OFF
  (`eslint.config.js:11,23`); build script is bare `vite build` (no `tsc -b`); `DataTest.jsx` route
  (`App.tsx:66-72`) dumps PII to console (~29 `console.log`).

---

## 2. Workstream A — New features

### A1. Monthly Recap (commit: `feat(recap): monthly wrap view`)

**UX:** new protected route `/recap` (default = current month) + `/recap/:month` (`YYYY-MM`).
Reuse Wrap's `Card`/`StatBody`/`BOLD_THEMES` engine at a smaller card count (~8 cards, not 20):
intro → distance → time → longest → fastest → active-days pixel strip (one month) → animal →
standing-in-circle teaser (if in a Circle) → share card link. Hub "Monthly Recap" tile goes live.

**Data:**
- Frontend computes from the user's own login (same principle as yearly Wrap — no new Strava scopes).
- New `stravaAPI.getActivitiesByRange(afterSec, beforeSec)` paginated helper (generalises
  `getAllActivities`; keep the old export as a thin wrapper so Wrap/Dashboard don't churn).
- New `hooks/usePeriodStats.ts`: `useMonthlyStats(activities, monthKey)` returning
  `{ distanceKm, runs, timeMin, elevationM, activeDays, streak, longestKm, fastestPace }` —
  **all via the §3 `isRunActivity` filter**. Weekly variant reuses it with a week key.
- `dataProcessor.getMonthlyStats` gets a `types` filter param (default run-only) rather than a
  second implementation.

**Sync tie-in (keystone for leaderboard):** on successful Monthly Recap load (real mode only —
never `?mock`), POST the aggregate to the backend (see B1). Fire-and-forget with silent catch;
must never block render.

**Acceptance:**
- `/recap` for a month with 0 runs renders the empty state (not a spinner, not NaN cards).
- Switching months refetches only that range (React Query cache key includes `monthKey`).
- `?mock` never hits the network for sync (assert in code + manual check).

### A2. Weekly Recap — STRETCH (commit: `feat(recap): weekly view`)

Same engine, 7-day window, ~5 cards. Only build if A1 + B1-B2 are done and it falls out of
`usePeriodStats` nearly free. Otherwise ship Phase 2 as monthly-only and keep the Hub tile
labelled accordingly. Do **not** build a separate weekly data pipeline — it must be a parameter
change (`period: "week" | "month"`), or cut it.

### A3. Leaderboard / Circles (commits: `feat(circles): api` → `feat(circles): ui`)

Follows `PHASE-2-CIRCLES.md` §§1-5; only deltas from that doc are noted here.

**Backend (new files, existing style — CommonJS, Mongoose 9):**
- `backend/src/models/MonthlyStat.js`:
  `{ stravaId: String(indexed), month: "YYYY-MM"(indexed), distanceKm, runs, timeMin, elevationM,
  activeDays, streak, updatedAt }`, compound unique `(stravaId, month)`.
- `backend/src/models/Circle.js`: `{ code: "RUN-XXXX"(unique), name, ownerStravaId, createdAt }`.
- `backend/src/models/CircleMember.js`: `{ circleCode(indexed), stravaId(indexed),
  firstname, profile, joinedAt, sharing: true }`, compound unique `(circleCode, stravaId)`.
- `backend/src/middleware/verifyStravaToken.js`: reads `Authorization: Bearer <token>`, calls
  Strava `GET /athlete` once, attaches `req.stravaId` (+ firstname/profile). 401 on bad token.
  Single place all write endpoints use — nobody can post someone else's stats without their token.
- `backend/src/routes/stats.js`: `POST /stats/sync` (verify → validate numeric body → upsert
  `MonthlyStat` for `month` defaulting to current `YYYY-MM`; also upsert `User` identity).
- `backend/src/routes/circles.js`:
  `POST /circles` (create, return `code` + share path `/circle/RUN-XXXX`),
  `POST /circles/:code/join` (verify → upsert member),
  `GET /circles/:code/leaderboard?month=` (public-read within code holders; join
  members `sharing:true` with their `MonthlyStat`; sort per `metric`, default `distanceKm`),
  `PATCH /circles/:code/me` (`{ sharing }` toggle / `{ leave: true }`).
- Mount both routers in `server.js`; add `GET /health` detail (`db: ok`) while there.

**Validation rules (server is authoritative):** `month` must match `^\d{4}-(0[1-9]|1[0-2])$`;
numerics finite and ≥ 0 with sane caps (e.g. `distanceKm < 5000`, `runs < 500`); `code` normalised
uppercase, `RUN-[A-Z0-9]{4}`; reject unknown `metric` with 400 + allowed list.

**Frontend (new files, existing theme):**
- `frontend/src/services/circlesAPI.ts`: thin client (`syncMonthlyStat`, `createCircle`,
  `joinCircle`, `getLeaderboard`, `updateMembership`) using `getValidAccessToken()` + `VITE_API_URL`.
- Routes: `/circles` (create/join form), `/circle/:code` (leaderboard view, public link — prompts
  Strava login only when joining/syncing), both lazy-loaded via `React.lazy`.
- Components: `CircleLeaderboard` (ranked rows: avatar, name, primary metric; self highlighted),
  `MetricTabs` (distance / runs / time / activeDays / streak), `PeriodLabel` (month display),
  `MyRankCard`, `ShareInviteButton` (copies `/circle/<code>` link), `StandingTeaser` embedded on
  the Monthly Recap ("You're #3 in Weekend Warriors").
- Hub "Leaderboard" tile goes live (`to: "/circles"`).

**Metrics:** default **distanceKm**; toggle runs / time / activeDays / streak. activeDays stays
prominent (rewards showing up; pure-distance boards demotivate casual friends).

**Acceptance:**
- Two real users in one Circle see each other ranked without either viewing the other's Strava
  (DB reads only — verified by backend logs / Mongo inspection).
- `sharing:false` member disappears from others' boards but still sees their own rank.
- Leaving removes membership; rejoin works via the same link.
- Empty-month board renders ("No runs logged yet — be the first").

---

## 3. Workstream B — Run-only correctness fix (commit: `fix(stats): run-only aggregates`)

Do this **before** A1/A3 so new features are born correct and MonthlyStat rows are clean.

1. New `frontend/src/utils/activityTypes.ts`:
   `export const RUN_TYPES = ["Run", "TrailRun", "VirtualRun"]`,
   `export const isRunActivity = (a) => RUN_TYPES.includes(a?.type ?? a?.sport_type)`.
   (Covers `sport_type` because Strava sometimes reports granular sport there.)
2. Thread it through **every** aggregate:
   - `dataProcessor.js`: `calculateTotalDistance` / `calculateTotalTime` / `getMonthlyStats` filter
     via `isRunActivity` (keep optional `{ includeAll }` escape hatch for future, default run-only);
     `getAveragePace` / `findPersonalRecords` switch from `=== "Run"` to the helper (widens to trail/virtual).
   - `Wrap.tsx` `useWrapStats` + `useBadges`: filter once at the top
     (`const runs = useMemo(() => activities.filter(isRunActivity), …)`) and derive everything
     (totals, calories, elevation, monthMap, runDates, weeks, streak) from `runs`.
   - `Dashboard.tsx`, `Cards.tsx`: same — totals, genre splits, animal `weeklyDist` from run-filtered list.
   - `mockData.ts`: keep generating Runs (already run-only) + document that mock == run-only baseline.
3. Backend: `roastController.analyzeRunningData` already Run-filters — widen its predicate to
   `RUN_TYPES` for parity (one-line change, same constant duplicated server-side).
4. Backfill note: `MonthlyStat` rows written before this fix would be polluted — since sync doesn't
   exist yet, there is nothing to migrate. Call it out in the sync PR description anyway.

**Acceptance:** with a test account containing 1 Ride (20 km) + 1 Walk (5 km) + 1 Run (10 km),
Wrap/Cards/Dashboard show 10 km everywhere totals appear; roast unchanged in behaviour.
Add `frontend/src/utils/__tests__/activityTypes.test.ts` (vitest or plain node assert — pick one,
wire `npm run test` if vitest) covering `isRunActivity` + filtered totals.

---

## 4. Workstream C — Scalability / reliability / architecture

Keep it proportional — solo-dev monorepo, not enterprise. Each item is a few hours max.

**Backend (`backend/`, commit: `chore(backend): hardening`):**
- `server.js`: extract inline `/api/users/*` handlers into `routes/users.js` + `controllers/users.js`;
  add 404 + central error middleware (JSON `{ error }`, no stack in prod); restrict
  `cors({ origin: [FRONTEND_URL, localhost], })`; add `express-rate-limit` on `/stats`+`/circles`
  (e.g. 60 req/min/IP — sync-on-visit must survive double-clicks, not abuse); `require`
  `MONGODB_URI` at boot with loud exit if missing; keep `express.json({ limit: '1mb' })`.
- Mongoose: add compound/secondary indexes (MonthlyStat `(stravaId,month)` unique,
  CircleMember `(circleCode,stravaId)` unique + `circleCode` index); set
  `mongoose.set('strictQuery', true)`; handle disconnect/reconnect log lines.
- Logging: replace hot-path `console.log` with a 10-line `utils/logger.js`
  (`info/warn/error` → stderr with timestamp; silent in test).
- Config: add `backend/.env.example` (`PORT, MONGODB_URI, FRONTEND_URL, STRAVA_*,
  GEMINI_API_KEY, STRIPE_*`); never commit `.env` (already gitignored — verify).

**Frontend (`frontend/`, commit: `refactor(frontend): data layer + hygiene`):**
- Adopt the React Query provider that's already mounted: `hooks/useStravaData.ts`
  (`useAthlete`, `useActivitiesRange`, `useMonthlyStats`) with `staleTime` 5 min / `gcTime` 30 min;
  migrate Recap + Circles first, Wrap/Dashboard opportunistically (no big-bang rewrite).
- Fail loudly: single `lib/apiConfig.ts` exporting `API_URL` that throws in prod builds when
  `VITE_BACKEND_URL`/`VITE_API_URL` is unset (pick ONE var name — today both appear; standardise on
  `VITE_API_URL` per root README and update `roastAPI.ts`, `stravaAuth.js`, `Cards.tsx`).
- Route-level `React.lazy` for Wrap/Dashboard/Cards/Roast/Circles; compress
  `public/new-bg-runners.png` (~10 MB) + animal PNGs (6-7 MB each) to WebP/AVIF (target < 300 KB
  each); lazy-load below-fold images.
- Delete or gate `DataTest.jsx`: remove route `App.tsx:66-72` + strip `console.log("Token:")`
  (`Roast.tsx:74`), `DataTest ×29`, `RoastCard/MusicPlayer` debug logs. Add ESLint `no-console`
  (warn, allow `warn/error`) and extend lint to `*.{js,jsx}`; turn `no-unused-vars` back ON;
  add `tsc -b` to build (`"build": "tsc -b && vite build"`).
- Split `Dashboard.tsx` only as touched (extract `MapSection`/`StatsGrid` when editing —
  no standalone 2k-line rewrite PR in Phase 2).

**Repo:** root `.gitignore` already covers `node_modules`/build/`.env*` — verify no stray root
`package.json`/`node_modules` regress (the old "921 changes" junk); keep single lockfile per app
(`package-lock.json`; drop `bun.lockb` if npm is canonical).

---

## 5. Workstream D — UI / animation polish (commit: `feat(ui): phase-2 polish`)

- Hub tiles for Monthly Recap + Leaderboard go live with the same pastel `Tile` treatment
  (no new design language).
- Recap + Leaderboard views reuse `Card`/`StatBody`/`BOLD_THEMES`, `Starfield`, `Navigation`;
  GSAP reveals via existing `@/lib/gsap` + `useGSAP`; honour `prefers-reduced-motion`
  (Wrap already gates on it — copy the `matchMedia` pattern, don't invent a new one).
- Per-section skeletons (no full-payload blocking spinner); empty states for 0-run months and
  empty Circles; error states with retry for failed Strava/backend fetches; mobile-first check
  (recap is a phone-forward surface — test at 360 px wide).
- Share cards: extend the Cards `html2canvas` pipeline to a monthly variant
  ("I'm #2 in Weekend Warriors — 42.3 km in Sep") + copy-link invite for Circles.
- Micro-interactions only where free: animated counters (`data-count`), progress bars
  (`data-grow`), rank-change highlight. No new animation lib.

---

## 6. Decisions needed from you (small, but blocking)

1. **Run-type set:** `["Run","TrailRun","VirtualRun"]` (recommended) vs strict `["Run"]`?
   Affects §3 + roast parity. Default in this plan: the wider triple.
2. **Weekly Recap:** full stretch (A2) or cut to monthly-only for Phase 2 launch?
   Default: build A2 only if A1+A3 land early; otherwise cut.
3. **Leaderboard metrics v1:** distance / runs / time / activeDays / streak (recommended) —
   drop any? "Suffering score"/roast-score stays Phase 3+.
4. **Env var name:** standardise on `VITE_API_URL` (root README) — confirm, then rename in 3 files.
5. **Test runner:** add `vitest` for the §3 unit tests, or hand-rolled node asserts to avoid a dep?
   Default: vitest (Vite-native, cheap).

---

## 7. Build order (each line shippable, land in this order)

1. `fix(stats): run-only aggregates` (§3) — correctness first; unblocks clean sync data.
2. `chore(backend): hardening` + `refactor(frontend): data layer + hygiene` (§4, backend half first)
   — indexes + validation infra before the first `MonthlyStat` row exists.
3. `feat(recap): monthly wrap view` (§A1 incl. `POST /stats/sync` + models + token-verify middleware).
4. `feat(circles): api` → `feat(circles): ui` (§A3).
5. `feat(ui): phase-2 polish` (§5) + enable the two Hub tiles.
6. `feat(recap): weekly view` (§A2) — only if steps 1-5 are green; else move to Phase 3.

Verify each step with: `cd frontend; npm run dev` (`?mock` for UI, real login for sync),
`cd backend; node src/server.js` against a test Mongo (never prod), and the §3
Ride+Walk+Run account check.

## 8. Test checklist (manual, ~20 min per pass)

- [ ] Run-only: mixed-type account shows run-only totals on Wrap/Cards/Dashboard/Recap.
- [ ] Monthly Recap: current month + past month + empty month render correctly.
- [ ] Sync: recap visit creates/updates `MonthlyStat`; revisit updates (no dupes — unique index holds);
        `?mock` writes nothing.
- [ ] Circles: create → copy link → second user joins → both ranked; toggle sharing hides;
        leave/rejoin works; bad code 404s; bad month/metric 400s.
- [ ] Resilience: backend down → frontend shows error+retry (no blank screen, no console token leak).
- [ ] Mobile 360 px + `prefers-reduced-motion` pass; Hub tiles navigate correctly.
