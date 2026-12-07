# Phase 5 — Cutover Runbook (Render + Vercel)

> **2026-12-01:** Roast, chat, Circles and stats sync were removed (see
> [OPEN-ISSUES.md](OPEN-ISSUES.md) section 5). Ignore the parts about them and
> Gemini here. `test-local.ps1` now runs 35 checks.

*Move production traffic from the Node service to the Go service. Follow in
order; every step has a rollback. Hosts: frontend Vercel, backend Render.*
*Context: docs/GO-VS-NODE-DECISIONS.md is the why; this file is the how.*

---

## Before you start (prerequisites)

- [ ] `backend-migration-go` pushed (done this session) with all 13 endpoints + parity tests green.
- [ ] Node parity smoke passing locally: `powershell -File scripts\parity\parity-smoke.ps1` (14/14 as of the last run).
- [ ] **Rotate the Gemini API key** (Google flags the current one as leaked → roast/chat 403). Put the new key in `backend-go/.env` and the Render env.
- [ ] `backend-go\scripts\test-local.ps1` → 116/116 (fake Strava, `strava_test` db); optionally `-RealGemini` once the new key is in.
- [ ] After A1: `go run ./cmd/apismoke -mode public -base https://<staging>.onrender.com -origin https://runwrapped.me -dump prod` → all PASS.
- [ ] Never set `STRAVA_API_BASE` / `GEMINI_API_BASE` on Render (they are ignored in production anyway).
- [ ] You have the Render dashboard open on the OLD Node service so you can read its env vars (values reused for Go).
- [ ] Decide the URL strategy: **keep the existing backend domain and only
  swap what serves behind it** (safest — no frontend env change needed), or a
  temporary staging URL first. This runbook uses the domain-swap strategy.

## Option A (recommended): new Render service, then swap

### A0. Repo-side prep — DONE (2026-11-02)
- `backend-go/go.mod` pins `go 1.27.0` (Render's native Go runtime accepts it).
- Production-mode verified locally: `APP_ENV=production` kills the dev dump
  (404), `ALLOWED_ORIGINS=https://runwrapped.me` echoes correct ACAO,
  foreign origins blocked, OPTIONS preflight → 204, `/health` → `{"ok":true}`
  even when Mongo is briefly unreachable (same stance as the Node server).
- Live parity smoke: 14/14 (docs/phase4-parity/README.md).

### A1. Create the Go service (staging first)
1. Render → New → Web Service → repo `AyushmaanSingh21/STRAVA_APP`.
2. **Branch: `backend-migration-go`** (staging verifies this exact branch;
   after merging to main, later flip the service's branch to main in Settings).
3. Root Directory: `backend-go` (the monorepo trick, same as Root=`backend` before).
4. Runtime auto-detects Go from `backend-go/go.mod`; if it asks:
   Build: `go build -o app ./cmd/server` · Start: `./app`.
5. Env vars (copy values from the old Node service, do NOT invent):
   - `MONGODB_URI` (same value)
   - `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` (the regenerated secret; login fails without both)
   - `GEMINI_API_KEY` (same value)
   - `GEMINI_MODEL=gemini-2.5-flash`
   - `ALLOWED_ORIGINS=https://runwrapped.me` (add `http://localhost:5173` if you test dev against prod API)
   - `APP_ENV=production` (disables the dev-dump route — see server.js parity)
   - Do NOT set `PORT`: Render injects it and `main.go` binds it.
6. Free instance → Deploy. First boot should log "Connected to MongoDB" then "Server listening on port". Health check path: Render "Health Check Path" = `/health` (it returns `{"ok":true}`).

### A2. Verify the Staging service without touching prod
```
curl https://<staging-host>.onrender.com/health
curl https://<staging-host>.onrender.com/api/users/count
curl -s https://<staging-host>.onrender.com/api/dev/dump   # must be 404 in production
curl -X POST https://<staging-host>.onrender.com/api/roast/generate -H "Content-Type: application/json" -d '{}'   # 400 Access token required
```
Then a full human pass: log in from `https://runwrapped.me`, land → recap →
roast → circles create/join/leaderboard → PATCH sharing. Every screen shows
Go-served data but is still using the old Node URL.

### A3. Swap
- If the old backend had a Render Custom Domain / the frontend uses
  `VITE_BACKEND_URL`: set the frontend env to the Go service URL,
  **Redeploy Vercel** (env change requires rebuild).
- If frontend used `STRAVA_APP` + proxy: point the custom domain at the Go
  service in Render dashboard (Settings → Domains) — no rebuild needed.
- Keep the OLD Node service running idly for a week (rollback instant).

### A4. Post-cutover checklist
- Strava OAuth callbacks unchanged (they hit runwrapped.me domain, not the service).
- Watch Render logs for the first real roasts (`[ROAST] Gemini failed` would
  mean a key/model/env issue — GEMINI_MODEL defaults correctly if unset).
- Freeze: after a week, Delete the Node service.

## Option B (emergency/faster): same service, new start command
On the existing Node service: Build Command →
`cd .. && go build -o backend-go/app ./backend-go/cmd/server`, Start Command
`./backend-go/app` — NOT RECOMMENDED (mixed cache dirs, node_modules cruft,
one hour of weirdness). Use Option A.

## Rollback playbook
- Domain-swap strategy: flip the domain / `VITE_BACKEND_URL` back to the Node
  service URL and redeploy. Data is in the SAME MongoDB — nothing to migrate,
  nothing lost. The parity smoke even proved both runtimes wrote identical
  shapes.
- If something breaks CORRECTLY in Go (new validation discovered), fix forward
  on the branch; keep a service gone bad serving 500s rather than data.

## Known residual differences (accepted, documented)
1. `/api/dev/dump` in production: both backends 404 (Node: route not declared;
   Go: gated off by `APP_ENV=production` at `cfg.DevMode()`).
2. GET on a POST-only Go route → 405 where Express gave 404 (frontend never does this).
3. `formatPace` wraps seconds at :60 (Node could print `10:60`); fix is unconditional.
4. `consistencyScore` unaffected — population stddev identical (golden-tested).
