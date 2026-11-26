# Backend → Go Migration Guide

**Read this before touching code.** Part 1 documents the backend exactly as it
exists (source of truth: `source code`); Part 2 is the step-by-step migration
plan. The golden rule: **the frontend never changes** — the Go backend must
expose the same paths, the same JSON shapes, and the same status-code behavior.

> Repo note: on `backend-migration-go` (branched from base) the backend contains
> the core + roast + proxy. The Circles/Stats routes live on `ui-redesign` —
> merge or `git checkout ui-redesign -- backend/` before porting them.

---

# PART 1 — Current backend, explained

## 1.1 Stack & footprint

| | |
|---|---|
| Runtime | Node.js + Express 4 (CommonJS) |
| DB | MongoDB via Mongoose 9 |
| AI | `@google/generative-ai` (Gemini) |
| External | Strava REST v3 (via axios / https) |
| Stripe | installed, **unused** (reserved for donation paywall) |
| Size | ~730 lines across 13 files |

## 1.2 File map

```
src/
├── server.js                    (74–102 lines)  app bootstrap, /health, /api/users/*, route mounting, dev dump gate
├── config/
│   ├── gemini.js                (41)            Gemini client + ROAST_SYSTEM_PROMPT
│   └── strava.js                (3)             'https://www.strava.com/api/v3'
├── controllers/
│   └── roastController.js       (208)           roast generation + analysis + chat
├── middleware/
│   └── verifyStravaToken.js     (36)            bearer-token auth via Strava /athlete
├── models/
│   ├── User.js                  (10)            identity row per athlete
│   ├── Circle.js                (20)            friend leaderboard group
│   ├── CircleMember.js          (16)            membership + sharing flag
│   └── MonthlyStat.js           (25)            cached per-athlete-per-month aggregate
└── routes/
    ├── roast.js                 (6)             2 mounts
    ├── proxy.js                 (39)            image proxy
    ├── stats.js                 (77)            monthly stat sync          (ui-redesign)
    └── circles.js               (193)           circles CRUD + leaderboard (ui-redesign)
```

## 1.3 Endpoint inventory (12 production endpoints + 1 dev-only)

| # | Method & path | Auth | Purpose |
|---|---|---|---|
| 0 | `GET /health` | — | Liveness probe; `{ok:true}` |
| ✗ | `GET /api/dev/dump` | — | Dev-only dump of `strava-data-dump.json`; **disabled when `NODE_ENV=production`** (not in git, server-gated) |
| 1 | `POST /api/users/track` | — | Upsert identity row on login |
| 2 | `GET /api/users/count` | — | `{"count": n}` social proof counter |
| 3 | `POST /api/roast/generate` | token in body | Strava fetch → analyze → Gemini roast |
| 4 | `POST /api/roast/chat` | — | Gemini coach chat |
| 5 | `POST /stats/sync` | Bearer | Upsert this month's aggregate (Recap calls it fire-and-forget) |
| 6 | `POST /circles` | Bearer | Create circle → `RUN-XXXX` invite code |
| 7 | `POST /circles/:code/join` | Bearer | Join via invite code |
| 8 | `GET /circles/mine` | Bearer | My circles + member counts |
| 9 | `GET /circles/:code/leaderboard` | none (code = invite) | Ranked board from cached MonthlyStats |
| 10 | `PATCH /circles/:code/me` | Bearer | `{sharing:bool}` privacy toggle / `{leave:true}` |
| 11 | `GET /api/proxy/image?url=` | — | Streams Strava CDN images (CORS bypass), 24 h cache |

### Request/response contract

```txt
# 1. POST /api/users/track
req:  { stravaId: string, firstname?, lastname?, profile? }
res:  { success: true }

# 2. GET /api/users/count            → { count: number }

# 3. POST /api/roast/generate
req:  { accessToken: string }
res:  { success: true,
        roast: string,
        stats: { totalActivities, totalDistance, totalTime, avgDistance,
                 avgPace "m:ss", fastestPace, slowestPace, paceVariance,
                 longestRun, shortestRun, shortRuns, mediumRuns, longRuns,
                 lastWeekRuns, lastMonthRuns, morningRuns, eveningRuns,
                 totalElevation, avgElevation, flatRuns, consistencyScore,
                 insights: string[] },
        athlete: { name, photo, location } }
err:  400 {error:"Access token required"} · 500 {error:"Failed to generate roast", message}

# 4. POST /api/roast/chat
req:  { message: string, conversationHistory: [{role,user|ai,content}], userData? }
res:  { success: true, response: string }

# 5. POST /stats/sync           (Authorization: Bearer <strava token>)
req:  { month? "YYYY-MM", distanceKm, runs, timeMin, elevationM?, activeDays?, streak? }
res:  { success: true, month, stat }
err:  400 "month must be YYYY-MM" / "stat out of range" · 401 invalid token · 502 Strava unreachable

# 6. POST /circles
req:  { name: "1–60 chars" }        res: { success, code:"RUN-7F3K", name, sharePath:"/circle/RUN-7F3K" }

# 7. POST /circles/:code/join       res: { success, code, name, sharing }
                                     err: 404 "Circle not found"

# 8. GET /circles/mine              res: { success, circles: [{code,name,members,sharing}] }

# 9. GET /circles/:code/leaderboard?month=YYYY-MM&metric=distance|runs|time|days|streak
res:  { success, circle:{code,name}, month, metric,
        entries: [{stravaId,firstname,profile,value,hasData,updatedAt,rank}] }
      (sorted desc by value; rank = index+1; only sharing:true members)

# 10. PATCH /circles/:code/me
req:  { sharing: boolean }  or  { leave: true }
res:  { success, code, sharing }  /  { success, left:true, code }
      err: 404 "Not a member of this circle"

# 11. GET /api/proxy/image?url=<encoded>
      streams body; sets Content-Type + Cache-Control: public, max-age=86400
```

## 1.4 Major functions & processes

### `generateRoast()` — roastController.js:6  ← the big one

```txt
accessToken (body) ──────────────────────────────────────────────┐
  GET /athlete                        → profile (id, name, city, photo)
  GET /athletes/:id/stats             → stats (kept raw, forwarded to client too)
  GET /athlete/activities?per_page=100 → activities[]
        │
        ▼
analyzeRunningData()  (roastController.js:71)
  · filter type === 'Run'
  · totals: distance km, moving hours, avg distance
  · paces[] = moving_min / km → avg / min(fastest) / max(slowest) / variance
    (sanity filter: 0 < pace < 20)
  · distance buckets: <5 short, 5–10 medium, ≥10 long
  · recency: runs within 7d / 30d
  · time-of-day: morning 5–11h, evening 17–21h (from start_date_local)
  · elevation: total, avg, count < 50 m ("flat")
  · consistencyScore (see below)
  · generateInsights(): rule-based one-liners
        │
        ▼
Gemini model.generateContent( ROAST_SYSTEM_PROMPT + analysis JSON )
        │
        ▼
res { roast, stats: analysis, athlete:{name,photo,location} }
```

- `ROAST_SYSTEM_PROMPT` — persona/quality contract, lives in `config/gemini.js`
- `calculateConsistencyScore()` (:151) — sorts run dates, computes gaps in days,
  avg gap + stddev, `score = 10 − min(stddev/2, 7)` clamped 1–10; <5 runs → 3
- `formatPace()` (:174) — decimal minutes → `"m:ss"`

### `chatWithAI()` — roastController.js:181
Single-shot Gemini call. Prompt = fixed coach persona + `userData` JSON +
`conversationHistory` (roles literally `"user"` / `"ai"`) + current message.
Frontend owns conversation memory; the server is stateless.

### `verifyStravaToken()` — middleware (auth model of the whole app)

```txt
Authorization: Bearer <strava access token>
  → GET https://www.strava.com/api/v3/athlete (8s timeout)
  → athlete.id becomes req.stravaId (string) — never trust a client-sent id
  → 401 if missing header, Strava 401/403
  → 502 if Strava unreachable
```

This is "sessionless auth": no JWT, no cookies — the Strava token itself is the
session, verified against Strava on every protected call. The one extra Strava
round-trip is the price; MonthlyStat caching exists precisely to avoid calling
Strava for leaderboards.

### `POST /stats/sync` — routes/stats.js
Validation with hard caps (distance ≤ 5000 km, runs ≤ 500, time ≤ 60000 min,
activeDays/streak ≤ 31, all ≥ 0) → upsert `MonthlyStat` (unique index
`stravaId+month`) → opportunistically refreshes the `User` identity row. Cheap:
zero Strava data calls beyond the token verification.

### Circles — routes/circles.js
- Invite codes: `RUN-` + 4 chars from an unambiguous alphabet (no O/0, I/1/L),
  `Math.random`, retried up to 5× on unique-index collision (Mongo `E11000`)
- Leaderboard reads **only cached MonthlyStats** — public to code holders, the
  code itself is the invite; never touches Strava; never exposes non-sharing members
- `/mine` excludes "mine" from `:code` parsing by declaration order
- Membership privacy: `sharing:false` hides your row from the leaderboard rank list

### `GET /api/proxy/image` — routes/proxy.js
Validates URL shape, streams with `https.get`, pipes straight to the response,
sets `Content-Type` + 24 h browser cache. Used so Strava CDN photos load from
the browser without CORS pain.

### server.js cross-cutting concerns
- `cors()` wide open (no origin allowlist — revisit at public launch)
- `express.json({ limit: '1mb' })`
- Mongo connected at boot; failures logged but server still starts
- `PORT` from env (Render/PaaS injects it), default 5000
- Dev dump route gated on `NODE_ENV !== 'production'`

---

# PART 2 — Step-by-step migration to Go

## Target

`backend-go/` — a single Go module producing **one static binary** with the
identical API surface. Tech: `net/http` + `chi` router (stdlib-ish, no magic),
official `mongo-go-driver`, Gemini via REST, Strava via `net/http`.

New repo layout:

```
backend-go/
├── cmd/server/main.go           boot: env, mongo, router, graceful shutdown
├── internal/
│   ├── config/config.go         env parsing (MongoURI, Port, GeminiKey, Origins)
│   ├── httpx/                   middleware: cors, json limit, logging, recover
│   ├── auth/verify.go           verifyStravaToken port → context {StravaID, Athlete}
│   ├── strava/client.go         typed client: Athlete(), Stats(), Activities()
│   ├── gemini/gemini.go         REST client: GenerateContent(prompt) → text
│   ├── models/                  User, Circle, CircleMember, MonthlyStat (bson tags)
│   └── handlers/
│       ├── health.go  users.go  proxy.go  roast.go  stats.go  circles.go
└── go.mod
```

## Phase 0 — Freeze the contract (do BEFORE writing Go)

1. Merge the latest backend from `ui-redesign` into this branch:
   `git checkout ui-redesign -- backend/` (brings stats/circles/middleware).
2. Write `scripts/api-smoke.js` (or plain curl file): one request per endpoint
   against the running Node server, saving golden JSON responses. Run with
   `MONGODB_URI` pointed at a **throwaway** Atlas database + your personal
   Strava token in env. This becomes the parity test harness in Phase 4.
3. Tag the Node server as the reference: `REF_PORT=5000`.

## Phase 1 — Scaffold (half a day)

1. `mkdir backend-go && cd backend-go && go mod init github.com/AyushmaanSingh21/STRAVA_APP/backend-go`
2. `go get go.mongodb.org/mongo-driver go-chi/chi/v5`
3. `internal/config`: read `PORT`, `MONGODB_URI`, `GEMINI_API_KEY`,
   `ALLOWED_ORIGINS` (improvement: close that open CORS while you're here),
   `NODE_ENV` → `APP_ENV` equivalent (gate the dev dump on it).
4. `cmd/server/main.go`: connect Mongo (`mongo.Connect`, 10 s timeout, ping),
   chi router, `http.Server` with `ReadHeaderTimeout`, SIGTERM graceful
   shutdown. `GET /health` → `{"ok":true}` — deploy this skeleton to Render
   day one to de-risk the runtime story.

## Phase 2 — Cross-cutting middleware (half a day)

Port, in order:
1. request logging + `recover` (502/500 mapping identical to Node)
2. CORS with allowlist (echo `Access-Control-Allow-Origin`, handle OPTIONS)
3. 1 MB body cap: `http.MaxBytesReader`
4. JSON decode helper: reject unknown/malformed bodies with 400 like Express does

Note: Express 4 silently treats malformed JSON as `{}` + throws via its error
handler — your smoke tests will pin the exact behavior; match 400s, don't match
Express quirks where the frontend never sees them.

## Phase 3 — Port endpoints, risk-ascending order

Each step = port → curl both servers → diff → commit. One endpoint per commit.

| Step | Endpoint | Notes for the Go port |
|---|---|---|
| 1 | `GET /health`, `GET /api/users/count` | trivial; Mongo `CountDocuments` |
| 2 | `POST /api/users/track` | `UpdateOne` with upsert=true; filter `{stravaId}` |
| 3 | `GET /api/proxy/image` | `http.Get` with URL validation, stream `resp.Body` into `ResponseWriter`, copy `Content-Type`, set 24 h cache header |
| 4 | `auth/verify.go` | shared middleware: read Bearer, GET Strava `/athlete` with 8 s timeout (keep the exact 401/502 mapping), stash `stravaId` + parsed athlete struct into `context.Context` |
| 5 | `POST /stats/sync` | same caps validation (keep constants identical!), `FindOneAndUpdate` upsert, `runValidators` ≈ manual caps |
| 6 | circles: create | code gen = `crypto/rand` over `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, retry loop on `E11000` (check `mongo.IsDuplicateKeyError`) |
| 7 | circles: join, mine | membership upsert; `/mine` = `Find` + `Find` + aggregate count grouped by circleCode |
| 8 | circles: leaderboard | read MonthlyStats for sharing members of the code, sort desc, rank = i+1, month regex `^\d{4}-(0[1-9]\|1[0-2])$` |
| 9 | `PATCH /circles/:code/me` | delete on `{leave:true}`, else require boolean `sharing` |
| 10 | `POST /api/roast/chat` | Gemini REST (below), stateless prompt built exactly like the Node template |
| 11 | `POST /api/roast/generate` | the full pipeline — port `analyzeRunningData` + `calculateConsistencyScore` + `generateInsights` as pure funcs with table tests |

**Gemini REST call** (replaces the Node SDK — there's no official Go one):

```go
// POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key=GEMINI_API_KEY
// body: {"contents":[{"parts":[{"text": prompt}]}]}
// response: candidates[0].content.parts[0].text
```
Read the model name from env (`gemini-1.5-flash-latest` default, matching
whatever `config/gemini.js` currently resolves via `getModel()`).

**JSON parity gotchas (write these down as you go):**
- Node serializes `Date` → ISO 8601 `...Z`; Go `time.Time` marshals the same —
  but Mongo `Decimal128`/float weirdness doesn't exist here, good.
- Numbers must not become strings (`runs: 12.0000` ≠ `12`) — use `int64`/`float64` carefully, and `Math.round` behavior = Go `math.Round`.
- `consistencyScore` uses `Math.min/std/sqrt` — keep as `float64` then round.
- `insights` order matters (frontend doesn't care, but parity diffs will).
- Error bodies: exactly `{"error": "..."}` (+ optional `message` on roast 500).

## Phase 4 — Parity test (one day)

1. Run Node on `:5000`, Go on `:5001` against **the same Mongo database**.
2. Drive the smoke harness against both; `diff` responses (mock `/health`,
   users, stats-sync, circles flows; roast needs one real Gemini call each —
   allow harmless prompt-side differences, the frontend only reads `roast`).
3. Also drive the **real frontend** against Go: set
   `VITE_BACKEND_URL=http://localhost:5001` and manually walk Hub → Dashboard →
   Wrap → Recap → Cards → Circles → CircleBoard → Roast with `?mock` and a
   real login.
4. Fix diffs, add each to the regression script.

## Phase 5 — Cutover (zero downtime)

1. Deploy the Go binary to a **new** Render service (`render`: build
   `go build ./cmd/server`, start `./server`); same env names, `/health` checks.
2. Flip traffic by changing `VITE_BACKEND_URL` in Vercel → redeploy frontend.
   No DNS change, instant rollback = flip env var back to Node.
3. Keep the Node service parked (at 0× spend / free) for one week.
4. After a quiet week: delete the Node service, delete the `stripe` dep if the
   donation route lands in Go first; archive `backend/` → `legacy/node-backend/`
   (keep it in-repo for a while, the schema knowledge inside is valuable).

## Phase 6 — Go-side upgrades (fold in while porting)

- `express-rate-limit` equivalent: `golang.org/x/time/rate` per-IP limiter on
  `/api/roast/*` (Gemini quota!) and circles writes
- `compression` middleware (`gzip` handler for JSON > 1 KB)
- Structured logging (`slog`): `[ROAST]`-style prefixes → `slog` key/values
- Graceful shutdown (already in the skeleton), `GOMAXPROCS` — free wins on a
  512 MB free-tier instance: Go idles at ~15–30 MB RAM vs Node's ~100 MB
- A tiny `Dockerfile` (scratch + static binary ≈ 15 MB image) — deploys anywhere

## Estimated effort

| Phase | Time |
|---|---|
| 0 contract + smoke harness | 0.5 day |
| 1 scaffold + deploy skeleton | 0.5 day |
| 2 middleware | 0.5 day |
| 3 all 12 endpoints | 1–1.5 days |
| 4 parity pass | 1 day |
| 5 cutover | 0.5 day |
| **Total** | **4–5 days** |

## Sequencing with the launch

Recommended: **deploy Express first (as planned), ship the donation paywall,
then migrate to Go** — why:
1. Migration while prod traffic = 0 users is risk-free *if* you've already
   deployed once and know where the env vars live.
2. The Stripe donation endpoint should be your first Go-native endpoint
   (webhook signature verification is easier to get right once in Go).
3. The Go port then targets a frozen, already-launched contract instead of a
   moving one.
