# CONTEXT for new workspace (paste this into new chat)

## Project
Strava Wrapped app. Frontend: Vite React TS, Tailwind, GSAP, shadcn, react-router, leaflet maps. Backend: Express, Mongoose, Strava OAuth/API, Gemini AI roast, Stripe.
Old repos: `AyushmaanSingh21/strava-frontend` (root `STRAVA_final`, code in `strava-frontend/`), `AyushmaanSingh21/strava-backend` (nested inside old root as gitlink, no `.gitmodules`).
New monorepo: `AyushmaanSingh21/STRAVA_APP` with `frontend/`, `backend/`, `docs/`. This file lives at repo root.

## What happened this session
1. On old `STRAVA_final` branch `ui-redesign`, `git pull` of `origin/ui-redesign` diverged (10 local vs 14 remote, duplicate messages). 3 merge conflicts: `Hero.tsx` (`z-0` class), `Navigation.tsx` (local 4 links Wrap/Cards/Roast/About vs incoming 1 link Dashboard), `index.css` (incoming pastel `[data-bold]` theming block). Resolved with `--theirs` (incoming), committed `ec4fb7e`, then user said local was old.
2. Verified `git diff origin/ui-redesign HEAD` empty, so `git reset --hard origin/ui-redesign` to `ff2adb7`. Branch clean.
3. The "921 changes" in VSCode were junk: stray root `npm install mongoose` created root `package.json` (only mongoose), `package-lock.json`, `node_modules/whatwg-url/...` untracked. Root had no `.gitignore`; `strava-frontend/.gitignore` did not cover root. Did not delete on user dismiss.
4. Backend gitlink `b9b139e -> ea17dc0`: `d07a33c` is real work (`src/models/User.js`, `src/server.js` 61 lines), `ea17dc0` is lockfile noise. User chose to leave it.
5. Agreed monorepo is best for solo dev. Vercel + Render support it via Root Directory, so Phase 1 deploys unaffected. Deployment on hold.

## New repo state (2026-09-08)
* Source: frontend from old `strava-frontend@ff2adb7` (dashboard, Wrap, Hub, mockData, Starfield), backend from old `strava-backend@ea17dc0`.
* Excluded: all `.git/`, all `node_modules/`, all `.env`, `dist/build/coverage`, `.vscode`.
* Copied: `frontend/*`, `backend/src + package.json + package-lock.json + .gitignore + strava-data-dump.json`, `docs/PHASE-2-CIRCLES.md + PLAN.md`.
* Branches pushed: `main` (initial squash commit), `ui-redesign` (same point, Phase 2 work here).
* Root `.gitignore` ignores `node_modules`, build output, `.env*`.

## How to run
* Frontend: `cd frontend; npm install; npm run dev` — needs `VITE_API_URL`.
* Backend (Go, on `backend-migration-go`): `cd backend-go; go run ./cmd/server` — reads a local `.env`-style file only if exported; set `MONGODB_URI, GEMINI_API_KEY, GEMINI_MODEL, APP_ENV, ALLOWED_ORIGINS` (a local `backend-go/.env` exists, untracked). Neo route check: `GET /health`.
* Node backend REMOVED from this branch (2026-11-02) after Phase 4 parity passed; retrieve via `git checkout <rev> -- backend/` if the Parity scripts need the source again (see docs/phase4-parity/README.md).

## Next
Execute docs/PHASE-5-CUTOVER.md (Render: new service Root=`backend-go`, env from old service, staging URL verify, then swap). Deploy cutover AFTER merging to main. Old repos can be archived anytime.
