# STRAVA_APP (monorepo)

Strava Wrapped-style app. Phase 1 is live from old repos. This repo is the clean Phase 2 workspace.

## Structure

```
STRAVA_APP/
  frontend/   Vite + React 18 + TS + Tailwind + GSAP + shadcn
  backend/    Express 4 + Mongoose 9 + Strava API + Gemini + Stripe
  docs/       PHASE-2-CIRCLES.md, PLAN.md
  CONTEXT.md  session handoff for new workspace
```

## Dev

Frontend:
```
cd frontend
npm install
npm run dev
```

Backend:
```
cd backend
npm install
cp .env.example .env   # then fill MONGO_URI, STRAVA_*, GEMINI_*, STRIPE_*
node src/server.js
```

Frontend talks to backend via `VITE_API_URL` (local: `http://localhost:5000`).

## Branches

* `main` — clean base, initialized from old `strava-frontend@ff2adb7` + `strava-backend@ea17dc0` (2026-09-08)
* `ui-redesign` — Phase 2 UI work continues here

## Deploy (on hold for Phase 2)

* Vercel -> this repo, Root Directory = `frontend`, Build = `vite build`, Output = `dist`
* Render -> this repo, Root Directory = `backend`, Build = `npm install`, Start = `node src/server.js`

Phase 1 stays live from old repos until Phase 2 is done.
