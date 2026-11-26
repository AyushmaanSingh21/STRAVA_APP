# Go Migration — Progress Report

*Branch: `backend-migration-go` · Written at the pause point, 2026-10-28*

---

## Where we are

Phases follow `docs/BACKEND-GO-MIGRATION.md` Part 2.

| Phase | Status | Notes |
|---|---|---|
| Setup: Go toolchain | ✅ Done | Go **1.27.0** installed on this machine via winget (`go build/vet/fmt` all working) |
| Phase 0 — contract freeze | ✅ Done (better than planned) | The full reference Node backend (incl. stats, circles, auth middleware, models) was **imported into this branch** and committed — the Node source of truth lives right next to the Go port now |
| Phase 1 — scaffold | ✅ Committed `fdfc24f` | Builds clean |
| Phase 2 — middleware | 🟡 Code written, build not yet verified, **not committed** | `backend-go/internal/httpx/` is on disk, wiring into `main.go` is on disk (uncommitted `M backend-go/cmd/server/main.go`) |
| Phase 3 — endpoints | ⬜ Not started | None ported yet (health only, from scaffold) |
| Phase 4 — parity | ⬜ Not started | |
| Phase 5 — cutover | ⬜ Not started | |

## Commits so far (this branch only, nothing lost)

```
fdfc24f go-mig: scaffold Go module - config, Mongo store with Mongoose-parity
         collections/indexes, health endpoint, graceful shutdown
7e4adc1 go-mig: import complete reference Node backend from ui-redesign
         (stats, circles, auth middleware, models)
5f06c9b monorepo: frontend + backend clean base (base commit)
```

## What exists in `backend-go/` right now

**Built + committed (`fdfc24f`):**

| File | What it does |
|---|---|
| `go.mod` | module `github.com/AyushmaanSingh21/STRAVA_APP/backend-go`, mongo-driver v2 pinned |
| `internal/config/config.go` | env parsing — `PORT`, `MONGODB_URI`, `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-2.5-flash`), `ALLOWED_ORIGINS`, `APP_ENV`. `DevMode()` mirrors `NODE_ENV !== 'production'` |
| `internal/store/store.go` | Mongo connect + ping; collection names locked to Mongoose's (`users`, `circles`, `circlemembers`, `monthlystats`); URI db-name parsing matches Mongoose rule (else `"test"`); `EnsureIndexes()` recreates the 5 unique/lookup indexes Mongoose declared |
| `cmd/server/main.go` | boots config → Mongo → mux → `/health` (`{"ok":true}`) → HTTP server; SIGTERM/SIGINT graceful shutdown; same failure stance as server.js (Mongo down ≠ crash) |

**Written but NOT yet verified/committed (Phase 2):**

| File | What it does |
|---|---|
| `internal/httpx/httpx.go` (new) | `JSON`/`Error` writers (`{"error": "..."}` shape exact), `DecodeBody` with the 1 MB cap, CORS with allowlist (falls back to wide-open like the old `cors()`), request logger (slog), panic recover → 500 |
| `cmd/server/main.go` (modified) | wraps the mux with `CORS → RequestLogger → Recover` chain |

## Verification status

- `go build ./...` — **passing** on the scaffold commit
- `gofmt` applied; `go vet` was in-flight when the step was paused
- httpx code: `go vet`/`build` **not yet run** on it → first action on resume

## Nothing is lost

- All work is committed on `backend-migration-go`; the uncommitted httpx
  changes sit harmlessly in the working tree and just need vet + build +
  one commit.
- `docs/` additions (`BACKEND-GO-MIGRATION.md`, `DEPLOYMENT.md`) are untracked
  — commit them too on resume.
- The frontend and deployed plans are untouched; branch discipline held
  (no branch switches, no files outside the repo).

## Resume plan (in order, one commit per step)

1. `go vet ./... && go build ./...` inside `backend-go`; fix anything; commit
   `go-mig: httpx middleware - CORS, logging, recover, body cap, JSON helpers`
   (this also picks up the `main.go` chain wiring)
2. Commit the two docs (`go-mig: add migration + deployment docs`)
3. Port `POST /api/users/track` + `GET /api/users/count` → `internal/handlers/users.go`
4. Port `GET /api/proxy/image`
5. Port `verifyStravaToken` → `internal/auth` (+ `internal/strava` client)
6. Port `POST /stats/sync`
7. Circles: create / join / mine, then leaderboard / patch-me
8. Roast: chat first, then `/generate` (Gemini REST + full analysis port)
9. Parity: node on `:5000` vs go on `:5001` diff + frontend walk-through
10. Cutover per doc Part 2 Phase 5

## Environment note (why the pause happened)

Two commands were rejected by the permission system because they contained
`Set-Location ..` / `cd ..`, which moves the shell out of the repo into the
Desktop folder. Correct pattern going forward (and used in the resume plan):
**one shell command action with the exact `workdir` parameter** — no directory
climbing inside commands. Commands like builds/commits are split into separate
calls with their own workdir (`...\\STRAVA_APP` for git, `...\\backend-go` for go).

### Standing rule (updated after a second incident)

A later file write used a mistyped path (`LENOVo` instead of `LENOVO`), which
created a file OUTSIDE the workspace — and the follow-up cleanup command
referenced that outside path, triggering another Desktop-access prompt.
Rule that now governs every action:

> All file operations and shell commands must stay strictly inside
> `C:\Users\LENOVO\Desktop\STRAVA_APP`. The `workdir` parameter is always set
> to an in-repo directory, `cd`/`Set-Location` never appears inside a command,
> and no command ever references a path outside the repo (including "cleanup"
> of accidental writes — those get reported to the user instead).

## Status after resume (updated)

Phases 0–3 complete and **Phase 4 complete** as of this session:

- Phases 0–2 done as stated above (toolchain, contract import, scaffold, httpx).
- Phase 3 — ALL endpoints ported and committed:
  - `go-mig: users endpoints` (track upsert incl. joinedAt-on-insert parity, count)
  - `go-mig: image proxy`
  - `go-mig: strava client + auth middleware` (GET /athlete verification → context)
  - `go-mig: stats sync` (month regex, range caps, monthlystats upsert, identity refresh)
  - `go-mig: circles` (create w/ 5-attempt collision retry, join, mine w/ sharing counts,
    leaderboard w/ metric aliases + rank sort, patch-me w/ leave)
  - `go-mig: roast generate + chat` (athlete/stats/activities calls, full analysis
    port incl. consistency score + insights, Gemini REST client, dev dump route)
- **Phase 4 — parity (done):**
  - Golden tests: `backend/scripts/parity/extract-node-roast.js` evaluates the REAL
    Node analysis functions and writes goldens into
    `backend-go/internal/handlers/testdata/`; Go golden tests
    (`roast_parity_test.go`) compare against them. All pass.
  - Live parity smoke: `parity-smoke.ps1` boots Node on :5000 + Go on :5001
    against the same Atlas DB — **14/14 checks passed** (health, dev dump
    fingerprint, users track upsert/count, proxy shapes, 401 boundaries,
    leaderboard 404s, roast validation shapes).
  - One REAL bug found and fixed by the harness: `parseJSDate` needed
    `.Local()` to match JS `getHours()` semantics (docs/GO-VS-NODE-DECISIONS.md §11).
  - Residual (needs a real Strava OAuth login): full authed-flow E2E —
    stats sync upsert comparison, circles create/join/leaderboard against each
    other, roastωμα generation with both runtimes live.
- **Phase 5 — in execution (started 2026-11-02):** `docs/PHASE-5-CUTOVER.md`
  updated with A0 repo-prep section (all repo-side cutover prep verified):
  - go.mod pins go 1.27.0; prod-mode behaviors verified locally
    (dev-dump 404 under APP_ENV=production, ALLOWED_ORIGINS echo + foreign
    blocked, preflight 204, health up even with Mongo temporarily down).
  - Node backend source removed from the branch (parity passed); archived
    parity artifacts under docs/phase4-parity/; goldens remain committed and
    `go test ./...` green standalone.
  - Remaining (requires the user's Render dashboard access):
    A1 create staging Go service (branch `backend-migration-go`, Root
    `backend-go`, env from old service) → A2 verify (`/health`, `/api/users/
    count`, dump 404, roast-shape 400s, human E2E on the site) → A3 swap
    `VITE_BACKEND_URL`/domain → A4 freeze old Node service. Rollback = flip
    back; same Mongo DB both sides, nothing to migrate.
- Architecture decisions + Node↔Go mapping for learning: `docs/GO-VS-NODE-DECISIONS.md`.
- `backend-go/strava-data-dump.json` note: dev dump route resolves the file
  from the server's working directory; `parity-smoke.ps1` runs it with CWD=
  `backend/` so zero copying is needed (frontend `?dump` mode already points
  at whatever port it runs on).
- The Atlas test cluster now contains one `parity-smoke-test` user row
  (written by the smoke run to both runtimes identically). Harmless; delete
  via Atlas/mongo tools if desired.



## Validation pass (2026-11-26) — every endpoint, no paid Strava API

Strava's API now requires a paid plan, so the authed flows were validated
against a local fake Strava (`backend-go/cmd/fakestrava`) with the new
`cmd/apismoke` suite (116 checks) — see `docs/TESTING-GUIDE.md` §0.

**Result: 116/116 fake mode (dump + synthetic athlete), 29/29 public mode
against a production-mode build.** Getting there surfaced real bugs that the
Phase 4 parity run could not reach (it only covered unauthenticated paths):

| # | Bug | Impact before fix | Commit |
|---|---|---|---|
| 1 | `upsertMember` put firstname/profile in both `$set` and `$setOnInsert` (ConflictingUpdateOperators) | **Every circle join 500'd; created circles had no members** (owner auto-join error was ignored) | `go-mig: fix circles join/create` |
| 2 | `EnsureIndexes` used multi-key maps + a shared options builder | Fresh DB got no compound/unique indexes on circlemembers/monthlystats (prod had them from Mongoose) | `go-mig: fix EnsureIndexes` |
| 3 | `dbNameFromURI` stopped at the `@` of credentials | DB name in an Atlas URI was ignored → always `test` (prod only fine because its URI has no db name) | `go-mig: fix Mongo db-name parsing` |
| 4 | Parity test compared against `time.Now()` | Suite red since ~Nov 9 (fixtures aged past 7 days) | `go-mig: fix time-bombed parity test` |
| 5 | Roast `analysis` used `omitempty` | Zero stats missing from API response, roast prompt and chat userData | same |
| 6 | Image proxy fetched any URL | SSRF (tried 169.254.169.254) | `go-mig: harden image proxy` |
| 7 | Real Strava dump (GPS) + 16 MB exe committed | Personal location data in repo | `chore: untrack real Strava dump` |

**Blocker found outside the code:** Google reports the current
`GEMINI_API_KEY` as *leaked* (403 "Your API key was reported as leaked").
Roast + chat fail until it's rotated — in `backend-go/.env` AND on Render.
The key is not in this repo's history; check the old repos.

Still open before launch:
- One `-mode real` apismoke pass once the Strava API plan is active.
- Frontend walk-through against Go must use `ui-redesign` (this branch's
  frontend predates circles/stats); plan the branch merge before cutover.
- `frontend` ships `VITE_STRAVA_CLIENT_SECRET` in the browser bundle
  (pre-existing; move the OAuth token exchange server-side).
