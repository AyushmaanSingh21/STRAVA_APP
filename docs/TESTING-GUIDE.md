# Testing Guide — Backend Self-Test Checklist

> **2026-12-01:** Roast, chat, Circles and stats sync were removed (see
> [OPEN-ISSUES.md](OPEN-ISSUES.md) section 5). Ignore the parts about them and
> Gemini here. `test-local.ps1` now runs 35 checks.

*How to verify every API endpoint of the Go backend in real life. Works with
a FREE Strava account — Strava Pro never affects our endpoints. If Strava
returns 403 "app inactive" during login, the backend is fine; that's the
Strava app-approval track (report it, we fix that separately).*

Swap `{API}` = your backend URL (staging Render URL during cutover, prod
after). Every "expect" matches what the Node backend returned too, so a
match means the Go port is correct. Render → Logs shows every request with
status while you test.

---

## 0. Automated suite — no paid Strava API needed (run this first)

Everything below (A–C) is automated in `backend-go/cmd/apismoke` (116
checks). In **fake** mode a local fake Strava (`backend-go/cmd/fakestrava`)
answers `/athlete`, `/athletes/{id}/stats` and `/athlete/activities`, so the
auth-protected routes (stats, circles, roast) are fully exercised with no
Strava subscription and no Gemini quota.

```powershell
# from the repo root; needs backend-go/.env with MONGODB_URI
powershell -ExecutionPolicy Bypass -File backend-go\scripts\test-local.ps1
#   -RealGemini   use your real GEMINI_API_KEY instead of the fake Gemini
#   -NoDump       synthetic athlete instead of strava-data-dump.json
#   -Keep         leave backend (:5099) + fake Strava (:5055) running
```

- **Database safety:** the script rewrites the URI to the database
  `strava_test` and aborts unless the backend's boot log confirms
  `db=strava_test`. Your real data (db `test`) is never touched. Delete
  `strava_test` in Atlas → Browse Collections whenever you like.
- **Fake tokens:** any token = the primary athlete; `fake-athlete2` (second
  runner, for joins/ranking), `fake-noruns`, `fake-bad` (Strava 401),
  `fake-forbidden` (403), `fake-strava-500` (→ backend 502), `fake-noid`.
- **Production guard:** `STRAVA_API_BASE` / `GEMINI_API_BASE` are ignored
  when `APP_ENV=production` (a fake Strava accepts any token). Never set them
  on Render.

Other modes of the same binary (`go run ./cmd/apismoke -h` in `backend-go`):

| Mode | Use | Writes? |
|---|---|---|
| `-mode public -base https://<staging>.onrender.com -origin https://runwrapped.me -dump prod` | staging / prod after deploy (A + B) | no |
| `-mode real` with env `STRAVA_TOKEN=<access token>` | section C with real Strava once the API plan is active | yes (that athlete's rows) |
| `-mode fake` | what `test-local.ps1` runs | yes (test db only) |

What fake mode can't prove: that Strava's live responses still have the
shape of the Nov 2025 dump. Do one `-mode real` pass after buying API access.

## A. No login needed

GET routes paste straight into the browser; POSTs via curl/Postman/Thunder
Client with header `Content-Type: application/json`.

| # | Call | Expect |
|---|---|---|
| A1 | `GET {API}/health` | `200 {"ok":true}` |
| A2 | `GET {API}/api/users/count` | `200 {"count": <number>}` |
| A3 | `POST {API}/api/users/track` body `{"stravaId":"my-test-user","firstname":"Test"}` | `200 {"success":true}` |
| A4 | re-POST A3 with different firstname | `200` — same row updated; A2 count unchanged |
| A5 | `POST {API}/api/users/track` body `{}` | `400 {"error":"Missing stravaId"}` |
| A6 | `GET {API}/api/dev/dump` | `404` (dev-only route correctly dead in prod) |
| A7 | `GET {API}/api/proxy/image` | `400 {"error":"Missing image URL"}` |
| A8 | `GET {API}/circles/RUN-0000/leaderboard` | `404 {"error":"Circle not found"}` |
| A9 | `GET {API}/circles/RUN-0000/leaderboard?month=2026-13` | `404` (code is checked before month) |

## B. Auth boundary checks (no token = testing security)

| # | Call | Expect |
|---|---|---|
| B1 | `POST {API}/stats/sync` body `{"distanceKm":10,"runs":1,"timeMin":30}` | `401 {"error":"Missing Bearer token"}` |
| B2 | `POST {API}/stats/sync` + header `Authorization: Bearer gibberish123` | `401 {"error":"Invalid or expired Strava token"}` |
| B3 | `POST {API}/circles` body `{"name":"Test Circle"}` | `401` |
| B4 | `GET {API}/circles/mine` | `401` |
| B5 | `POST {API}/circles/RUN-0000/join` body `{}` | `401` |
| B6 | `POST {API}/api/roast/generate` body `{}` | `400 {"error":"Access token required"}` |
| B7 | `POST {API}/api/roast/chat` body `{}` | `400 {"error":"Message required"}` |

## C. Full flow with a real token (the "every endpoint" test)

Get the token from your own OAuth flow: open the frontend, go to the
Strava login, and grab the `Authorization: Bearer <token>` header from the
Network tab (DevTools) of any API request — or walk the OAuth exchange
manually with your client id + the secret from the Render dashboard.

`TOKEN` below = that access token. Header on every call:
`Authorization: Bearer $TOKEN` and `Content-Type: application/json`.

| # | Call | Expect / note |
|---|---|---|
| C1 | `POST {API}/stats/sync` body `{"distanceKm":42.5,"runs":6,"timeMin":260,"elevationM":300,"activeDays":5,"streak":2,"month":"<current YYYY-MM>"}` | `200 {"success":true,...}` — then re-POST the same body: SAME stat, no duplicate row (tokens the journey works) |
| C2 | `POST {API}/circles` body `{"name":"My Test Crew"}` | `200 {"code":"RUN-XXXX","sharePath":"/circle/RUN-XXXX"}` — SAVE the code |
| C3 | `POST {API}/circles/RUN-XXXX/join` | `200 {"sharing":true}` (owner auto-joined at create; join endpoint is friend-facing) |
| C4 | `GET {API}/circles/mine` | `200` — your circle listed, `"members":1` |
| C5 | `POST {API}/circles/RUN-XXXX/join` from a SECOND Strava account | `200`; `/circles/mine` now shows `"members":2` |
| C6 | `GET {API}/circles/RUN-XXXX/leaderboard` | `200` entries sorted by value desc — your row `"value"` from C1, `"hasData":true`; try `?metric=runs` / `?metric=streak` (re-ranked each time) |
| C7 | `PATCH {API}/circles/RUN-XXXX/me` body `{"sharing":false}` | `200 {"sharing":false}` — C6 now hides you |
| C8 | `PATCH` body `{"sharing":true}` → back on the board; body `{"leave":true}` | `200 {"left":true}`; then `GET /circles/mine` no longer lists the circle |
| C9 | `POST {API}/api/roast/generate` | `200 {"roast":"...","stats":{...},"athlete":{"name":"You ..."}}` ← the money shot: proves token verify + the 3 Strava calls + analysis + Gemini |
| C10 | `POST {API}/api/roast/chat` body `{"message":"how can I improve?","userData":<stats from C9>}` | `200 {"response":"...coach advice..."}` |

## D. What "everything works" means

- **A + B all match** → routing, validation sequences, auth boundaries, CORS
  all correct.
- **C1 succeeds** → Bearer-token auth + monthly upsert path correct.
- **C9 succeeds** → the ENTIRE authed pipeline works end to end; if it fails
  once with a Gemini 429/timeout, retry once — an LLM hiccup is not a Go bug.
- Any mismatch → copy the failing request + response + the Render log line
  into the issue; Node reference behavior is documented in
  `docs/GO-VS-NODE-DECISIONS.md` and golden tests sit in
  `backend-go/internal/handlers/testdata/`.

---

*Local variant:* the same checks against your own machine
(`cd backend-go; go run ./cmd/server` + a local .env) with `{API}` =
`http://localhost:5001`, and `GET /api/dev/dump` returns 200 in dev mode
(`APP_ENV` unset) — fingerprinting script: `docs/phase4-parity/`.
