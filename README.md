# STRAVA_APP (monorepo)

Strava Wrapped-style app for runners. Phase 1 is live from old repos. This repo is the clean Phase 2 workspace.

## Structure

```
STRAVA_APP/
  frontend/    Vite + React 18 + TS + Tailwind + GSAP + shadcn
  backend-go/  Go 1.27 (net/http + mongo-driver v2) + Strava API + Gemini   (branch backend-migration-go)
  docs/        migration, cutover, testing guides
  CONTEXT.md   session handoff for new workspace
```

The original Express backend (`backend/`) still lives on `main` / `ui-redesign`;
on `backend-migration-go` it was replaced by `backend-go/` after a parity pass
(see `docs/BACKEND-GO-MIGRATION.md`, `docs/GO-VS-NODE-DECISIONS.md`).

## Dev

Frontend:
```
cd frontend
npm install
npm run dev
```

Backend (Go) — env vars must be exported (the binary does not read `.env` itself):
`MONGODB_URI`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `APP_ENV`, `ALLOWED_ORIGINS`, `PORT` (default 5000).
```
powershell -ExecutionPolicy Bypass -File backend-go\scripts\run-local.ps1   # loads backend-go/.env
```

Frontend talks to backend via `VITE_BACKEND_URL` / `VITE_API_URL` (local: `http://localhost:5000`).

## Testing the API (no paid Strava API needed)

```
powershell -ExecutionPolicy Bypass -File backend-go\scripts\test-local.ps1
```
Runs 125 endpoint checks against a local fake Strava, writing only to the
`strava_test` database. Details: `docs/TESTING-GUIDE.md` §0.

## Branches

* `main` — clean base, initialized from old `strava-frontend@ff2adb7` + `strava-backend@ea17dc0` (2026-09-08)
* `ui-redesign` — Phase 2 UI work (circles, recap) continues here
* `backend-migration-go` — Go backend port

## Deploy (on hold for Phase 2)

* Vercel -> this repo, Root Directory = `frontend`, Build = `vite build`, Output = `dist`
* Render -> this repo, Root Directory = `backend-go`, Build = `go build -o app ./cmd/server`, Start = `./app` (see `docs/PHASE-5-CUTOVER.md`)

Phase 1 stays live from old repos until Phase 2 is done.
