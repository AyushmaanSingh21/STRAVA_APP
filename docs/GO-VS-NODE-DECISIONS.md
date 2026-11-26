# Go vs Node — Every Decision and Architectural Change, Explained

*Why the Go backend (backend-go/) looks the way it does, compared to the old
Node backend (backend/src/). Written so the author can learn the mapping —
each section pairs the old file/route with the new one and explains WHY.*

---

## 1. The big picture: what actually changed

| Concern | Node (old) | Go (new) | Why |
|---|---|---|---|
| Runtime | V8 single-threaded event loop, async I/O | Native goroutines, blocking calls scheduled by the runtime | Same I/O model in practice (non-blocking), but no callback/promise chains to reason about |
| Server | Express app with `app.use(...)` chains | stdlib `net/http.ServeMux` + hand-rolled middleware decorators | Express's value (routing, middleware) is ~300 lines of code we now own and fully understand |
| Routing | Scoped routers (`app.use('/circles', router)`) | Flat method+path patterns (`mux.HandleFunc("POST /circles/{code}/join", ...)`) | Go 1.22+ patterns replaced the entire router library — one file (`cmd/server/main.go`) shows every route |
|ORM| Mongoose (schemas, validation, autoIndex) | Raw `mongo-driver/v2` with explicit `bson.M` documents | Mongoose's magic (defaults, validators, casts) was the *reason* several APIs behaved subtly; we chose to replicate those rules by hand rather than import an abstraction we'd have to learn twice |
| Auth state | `req.stravaId`/`req.athlete` mutated by middleware | Values attached to `request.Context()` | Go handlers receive a per-request immutable context instead of a mutable request object — no middleware can accidentally clobber another's |
| External calls | axios (throws on non-2xx) | stdlib `net/http` + typed errors | One less dependency; error type is explicit so 401-vs-502 mapping stays obvious |
| Gemini | `@google/generative-ai` SDK | Plain REST call to the `:generateContent` endpoint | The SDK did nothing else; REST is transparent, versionable, and has no dependency conflicts |

Everything else — endpoints, JSON shapes, HTTP statuses, validation messages,
collection names, index definitions — was ported **identically** on purpose.
Parity is the whole point: the frontend must not change.

---

## 2. Process model & lifecycle

**Node:** `app.listen(PORT, cb)`; process exit = connection dropped mid-flight.
Ctrl+C just kills the process.

**Go (`cmd/server/main.go`):** explicit lifecycle:

1. Load config → connect to Mongo (ping to fail fast) → `EnsureIndexes`.
2. `http.Server` with `ReadHeaderTimeout: 5s` — mitigates Slowloris-style
   request flooding for free (Express had nothing like this configured).
3. Boot in a goroutine; main goroutine waits on SIGTERM/SIGINT.
4. On shutdown: `srv.Shutdown(10s)` → drains in-flight requests → closes
   Mongo. Kubernetes/Render/blue-green deploys give SIGTERM first, so
   **in-flight requests complete** instead of 502ing.

*Same stance kept:* if Mongo is unreachable at boot, the Node app logged and
kept serving (routes that touch DB then 500'd). We copied that stance instead
of failing fast, so a Render boot race (DB up seconds later) can't take the
Service down.

---

## 3. Routing: ordered Express routers → Go's precedence algorithm

**Node:** `app.use('/circles', circlesRouter)` and inside, declaration order
decides matching (that's why `GET /mine` was declared BEFORE `/:code/...`
routes — otherwise "mine" would parse as a code). Fragile but explicit.

**Go:** patterns are matched by *specificity*, not declaration order:

```go
mux.HandleFunc("GET /circles/mine", handlers.MyCircles(st))            // literal always wins
mux.HandleFunc("GET /circles/{code}/leaderboard", handlers.Leaderboard(st))
```

`/circles/mine` can NEVER shadow into `{code}` — the router guarantees it, so
the ordering bug class disappears. The `{code}` segment is read with
`r.PathValue("code")` instead of `req.params.code`.

Method routing (`"POST /circles"`, `"PATCH /circles/{code}/me"`) also replaces
`router.post(...)`/`router.patch(...)` — and a wrong-method request to a
registered path (e.g. `GET /circles`) now gets Go's automatic 405, where
Express would 404. Strictly more correct, and the frontend never sends
wrong methods (checked in parity).

**Collision note:** group endpoints moved from Express paths
(`/stats`, `/circles`) to identical Go paths — no renames. The plan doc had
suggested `/api/stats`; we rejected that to keep URL parity with production
links and screenshots.

---

## 4. Middleware: `app.use` chain → function decorators

**Node:** `app.use(cors()); app.use(express.json({limit:'1mb'}));` — global,
implicit ordering.

**Go (`internal/httpx/`, wired in `main.go`):**

```go
root = httpx.CORS(cfg.AllowedOrigins, root)   // outermost
root = httpx.RequestLogger(logger, root)
root = httpx.Recover(logger, root)            // innermost... actually wraps everything, see source
```

Each middleware is just a function that wraps an http.Handler and calls
`next.ServeHTTP(w, r)`. Same execution order semantics as Express (outermost
first), but visible in 3 lines instead of scattered registration.

**What each does (and what changed):**

| Middleware | Old behavior | New behavior |
|---|---|---|
| `httpx.JSON/Error` | Express res.json/error shape implicitly | Explicit helpers; every endpoint writes `{"error": "..."}` — the exact shape Node produced |
| `httpx.Recover` | The default Express error handler turned unhandled sync throws into 500 *if registered*; actually it wasn't — a throw crashed the process (pm2/Render restarts) | Any handler panic → logged 500, server keeps running. Strict improvement |
| `httpx.RequestLogger` | Scattered `console.log('[ROAST]...')` | Structured `slog` line per request: method, path, status, duration (Render logs stay greppable) |
| `httpx.CORS` | `cors()` — wide open (any origin, all methods) | Reads `ALLOWED_ORIGINS` (comma list). Empty = still wide open (safe deploy default), set = echo-origin allowlist in code — Render was reviewed |

*Decision:* kept "empty means open" to avoid breaking deploys the first time
ALLOWED_ORIGINS is unset; the plan is to set it in prod and then flip.

**Body limit:** `express.json({limit:'1mb'})` → `http.MaxBytesReader(w, r.Body, 1<<20)`
in `httpx.DecodeBody` (used by every POST endpoint). Node rejected bodies with
413; Go's MaxBytesReader also surfaces an error → we map malformed/oversized
bodies to 400 `"invalid JSON body"` (identical behavior to Node's JSON parse
fail path for all realistic payloads in parity tests).

---

## 5. Async model: promises → context

**Node:** every route was `async (req, res)`; each Mongo/HTTP call `await`ed.
Timeouts default to none (!) — axios got explicit 8s for auth, none for the
3 Strava fetches in roast, none for mongoose queries.

**Go:** one rule everywhere — `ctx` flows from `request.Context()` (client
disconnect cancels work) into DB calls and outbound HTTP; helpers define a
per-request budget:

- `handlers.reqCtx()` = 10s Mongo budget (matches Atlas's default
  serverSelectionTimeoutMS that the Node app had implicitly).
- `strava.GetAthlete` = 8s (same as Node's axios config).
- gemini client = 60s (LLM latency; Node had *no Gemini timeout* — noted as a
  trackable improvement to revisit after parity).

*The lesson:* in Go, timeouts are explicit at the call boundary, which makes
latency bugs visible at review time.

---

## 6. Data layer: Mongoose schemas → hand-rolled documents

**Node:** each model declared a Mongoose schema (defaults, validators,
`unique` index, `trim`/`uppercase` transforms) and `mongoose.model(...)`
lowercase-pluralized the collection name.

**Go (`internal/store/store.go` + per-handler logic):**

### 6.1 Collection names — locked, not assumed
```go
ColUsers = "users"; ColCircles = "circles"; ColMembers = "circlemembers"; ColMonthlyStats = "monthlystats"
```
Mongoose stores `User` in `users`, `CircleMember` in **`circlemembers`** (NOT
circle_members — classic Mongoose trap). Production data lives under those
names, so the Go app pointed at the same DB renders identical data. This is
THE most important parity invariant; there is a test (golden config asserts
the names) and the parity run confirms.

### 6.2 Indexes — created at boot
Mongoose `unique: true` + `index: true` created indexes lazily at runtime
(autoIndex). Go declares the same 5 indexes explicitly in `EnsureIndexes()`
at startup: users.stravaId (unique), circles.code (unique), circlemembers
compound (circleCode, stravaId) unique + two lookups, monthlystats (stravaId,
month) unique + two lookups. *Learning:* explicit beats auto — index state
is now code-reviewed, and skip/autoIndex ambiguity of Mongoose disappears.

### 6.3 Validation — moved to the handlers, copied verbatim

Mongoose validators (min/max on MonthlyStat, match on month, trim/uppercase
transforms) are now plain Go checks **in the same order with the same error
strings**:

- `month must be YYYY-MM` (regex identical)
- `stat out of range` caps: distanceKm≤5000, runs≤500, timeMin≤60000,
  elevationM≤200000, activeDays/streak≤31
- circle name 1–60 chars
- code normalization = `String(raw).toUpperCase().trim()` — ported as
  `strings.ToUpper(strings.TrimSpace(raw))`

### 6.4 Upserts — the trickiest parity surface

Mongoose's `findOneAndUpdate(..., {upsert:true})` silently does things raw
Mongo doesn't:

1. **$set skips undefined fields.** Node posted `{stravaId, firstname}` and
   the $set contained ONLY those keys. Raw Go builds the `bson.M{"$set": ...}`
   dynamically, skipping empty strings — same result.
2. **Schema defaults apply on insert** (`joinedAt`, `sharing: true`). Replicated
   with `$setOnInsert: { joinedAt: now, sharing: true, ... }` so re-upserts
   never overwrite existing values.
3. **`setDefaultsOnInsert`** (join endpoint) = same $setOnInsert trick.
4. **Casting:** Mongoose stored numbers as doubles; `Math.round(runs)` → Go
   `round()` (`int64(v+0.5)` — careful: Go's math.Round is banker's, JS
   rounds half-away, so we hand-wrote `floor(x+0.5)` semantics).

*Where this shows up:* `/api/users/track` (joinedAt only on first login),
`/stats/sync` (stat doc re-created or updated correctly, updatedAt always
fresh), circles create/join (owner auto-join with defaults).

---

## 7. Auth: token middleware, three-times-port

**Node (`middleware/verifyStravaToken.js`):** header `Bearer X` → axios GET
strava /athlete → 401/403 there → our 401; network trouble → our 502; success:
`req.stravaId = String(athlete.id); req.athlete = athlete; next()`.

**Go (`internal/auth/auth.go`):** identical flow, but results go on
`request.Context()`:

```go
sc, ok := auth.FromContext(r.Context()) // {StravaID, Athlete}
```

Error mapping lives in one place (`*strava.StatusError` + `errors.As`) instead
of a try/catch poking at axios error shapes. Every protected endpoint declares
`auth.Middleware(func(w, r) { ... })` instead of adding the JS function
inline — visually obvious which routes are protected.

Note **whose** token: `/api/roast/generate` in BOTH backends trusts
`accessToken` from the request body (frontend flow) while stats/circles use
the Bearer header — an inconsistency inherited from the old design, ported
as-is on purpose (parity first; can migrate later behind a flag).

---

## 8. External APIs

### Strava (`internal/strava/`)
Same base URL (`https://www.strava.com/api/v3`). Three calls:
`Get /athlete`, `Get /athletes/{id}/stats`, `Get /athlete/activities?per_page=100`.
`StatusError{Code, Body}` collapses axios's error object into the two facts we
actually branch on. Response JSON decoded into narrow structs — the Go
compiler now enforces which fields exist (axiomatic fix for the classic
"undefined is not a function" class).

### Gemini (`internal/gemini/client.go`)
Node SDK → REST, byte-for-byte the same request the SDK built:

```
POST https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=...
{
  "contents": [{"parts": [{"text": prompt}]}],
  "generationConfig": {"temperature":0.9,"topP":0.95,"topK":40,"maxOutputTokens":2048}
}
→ candidates[0].content.parts[0].text
```

`ROAST_SYSTEM_PROMPT` copied verbatim (comments in both codebases point at
each other as the source of truth). Generation settings identical to
`getModel()` in `config/gemini.js`. *Anything that changed the LLM's output
distribution would break parity where we can't diff automatically — so we
didn't. Roast parity = human check in the live run.*

---

## 9. Config & env

| Var | Old | New |
|---|---|---|
| `PORT` | `process.env.PORT \|\| 5000` | same default |
| `MONGODB_URI` | mongoose.connect | mongo.Connect (+ URI db-name parsing that mirrors Mongoose's rule: URI path db else `"test"`) |
| `NODE_ENV` | gates the dev dump route | still honored; new canonical name `APP_ENV` (`config.DevMode()` falls back to NODE_ENV) |
| `GEMINI_API_KEY` | SDK key | REST key; missing key = handlers return the same 500 shape with a clear log |
| `GEMINI_MODEL` | hardcoded in 4 places (SDK model option ROAST_SYSTEM_PROMPT mention) | one env var, default `gemini-2.5-flash` — a small convergence win |
| `ALLOWED_ORIGINS` | (didn't exist; cors() open) | new allowlist control |
| Codes in dumps | — | unchanged names so frontend env reuses `backend/.env`/Render vars identically |

---

## 10. Learned gotchas (the ones that make you comfortable this is real)

1. **Mongoose pluralization** is not snake_case — `circlemembers` caught us in planning twice.
2. **`$set` + upsert ≠ schema defaults.** Without `$setOnInsert`, a raw upsert
   silently drops `joinedAt`/`sharing` on first insert. We caught this in
   review; Node correctness relied on Mongoose internals.
3. **JS `Math.round` is half-away-from-zero; Go's `math.Round` is
   half-to-even.** For pace/consistency math we wrote rounding explicitly.
4. **`formatPace` seconds-wrap bug exists in Node** (`10:60` possible — Math.round((pace-min)*60) can hit 60). Go clamps minutes+1/seconds-60.
   Chose the superior behavior; flagged in `internal/handlers/roast.go`.
5. **Population stddev in consistency score** — JS used Σ(g−μ)²/n; replicate exactly.
6. **`req.body.month` may be missing** → current month key; UTC month keys
   (`%Y-%m`) computed with `time.Now().UTC()` to mirror `getUTCFullYear`.
7. **Express route declaration order matters;** Go's specificity routing makes
   that class of bug impossible.
8. **e10n of `.lean()` objects**: Node routes destructure freely; in Go every
   field access is an explicit assertion (`v, ok := m["sharing"].(bool)`),
   which turns two silent undefined-prop bugs into compile-time-visible flows.
9. **Strava club API removed Sept 2026** (from Circle.js comment) — the Go
   circles design inherits "invite code IS auth" unchanged.
10. **json.Encoders adds a trailing newline** (Express didn't). Harmless to
    every client — curled/compared in parity tooling with whitespace-stripped bodies.
11. **JS `new Date(iso).getHours()` vs Go`time.Parse(...).Hour()`** — the
    golden parity harness caught this live: parsing a "Z"-suffixed Strava
    timestamp gives an instant in the string's zone; `getHours()` reads the
    MACHINE-local hour, `t.Hour()` reads the PARSED zone's hour. Fixed by
    returning `parsed.Local()` from `parseJSDate` so both runtimes bin
    morning/evening runs identically on any machine. The parity test suite
    (`backend-go/internal/handlers/roast_parity_test.go`, goldens in
    `testdata/`) locks this: regenerate goldens ANY time the Node analysis
    changes, then `go test ./internal/handlers/ -run TestParity`.

---

## 11. Files ↔ files map

| Node | Go |
|---|---|
| `backend/src/server.js` | `cmd/server/main.go` (+ httpx for CORS/LOG/recover) |
| `backend/src/config/strava.js` | `internal/strava/client.go` constants |
| `backend/src/config/gemini.js` | `internal/gemini/client.go` |
| `backend/src/middleware/verifyStravaToken.js` | `internal/auth/auth.go` |
| `backend/src/models/*.js` | `internal/store/store.go` (names/indexes) + validation in each handler |
| `backend/src/routes/stats.js` | `internal/handlers/stats.go` |
| `backend/src/routes/circles.js` | `internal/handlers/circles.go` + `circles_support.go` |
| `backend/src/routes/proxy.js` | `internal/handlers/proxy.go` |
| `backend/src/routes/roast.js` + `controllers/roastController.js` | `internal/handlers/roast.go` (+ `strava/endpoints.go`) |
| `backend/src/routes/*` POST bodies | `httpx.DecodeBody` (1MB cap) |
| dev dump route (server.js) | `main.go` inline, gated by `DevMode()` |

---

## 12. Deliberate non-changes (parity contract)

- Every URL string, status code, JSON key, and error message copied exactly.
- Same collection names in the same DB — **the Go binary reads/writes
  production-compatible data from day 1**. Rollback is just process-swap.
- Frontend needs zero changes; `VITE_BACKEND_ROOT`/proxy paths keep pointing
  at the Render service URL.
- The Node reference stays in the repo (imported on this branch) as the
  living parity contract that can boot under Docker in seconds.

## 13. Phase 5 cutover plan (Render)

- New Render service (or reuse): Root Directory `backend-go`.
- Build: `go build -o app ./cmd/server`; Start: `./app`.
- Go version: Render auto-detects go.mod (1.27 toolchain line).
- Env: reuse Node values; ADD `APP_ENV=production`,
  `GEMINI_MODEL=gemini-2.5-flash`, `ALLOWED_ORIGINS=https://runwrapped.me`
  (+ localhost if needed while staging). `strava-data-dump.json` NOT needed in
  prod (dump route disabled by APP_ENV).
- Deploy strategy: keep the old Node service alive as fallback; switch the
  frontend's `VITE_BACKEND_URL` DNS name or Render domain, verify sha'd flows,
  then decommission — rollback is a Render domain flip / start-command revert.

## 14. More gotchas (found in the 2026-11-26 validation pass)

12. **`$set` and `$setOnInsert` may not name the same path.** Mongoose
    builds one `$set` from the doc and adds only *missing* defaults on
    insert; a hand-rolled upsert must do the same or Mongo rejects it with
    ConflictingUpdateOperators (circles join was 100% broken by this).
13. **Index keys must be ordered (`bson.D`).** mongo-driver v2 refuses
    multi-key maps for keys — and Go maps have no order anyway.
14. **Don't share an `IndexOptions` builder between indexes** — the driver
    writes the generated name into it, so later indexes inherit it.
15. **Never swallow a write error you'd 500 on in Node.** The ignored
    `upsertMember` error turned a loud failure into silent memberless circles.
16. **Tests must own their clock.** `analyzeRunningDataAt(acts, now)`.
17. **`omitempty` is not JSON-neutral**: JS emits `0`, Go drops the key.
