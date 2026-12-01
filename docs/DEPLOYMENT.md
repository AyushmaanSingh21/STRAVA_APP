# RunWrapped.me — Deployment Guide

> **2026-12-01:** Roast, chat, Circles and stats sync were removed (see
> [OPEN-ISSUES.md](OPEN-ISSUES.md) section 5). Ignore the parts about them and
> Gemini here. `test-local.ps1` now runs 35 checks.

Monorepo: `frontend/` (Vite + React + TS) and `backend/` (Express + Mongoose + Gemini).
This doc covers the current verified state, deploy options (Vercel/Render and
DigitalOcean), env vars, and the launch checklist.

---

## 1. Current verified state (2026-10-28)

- [x] Frontend: `tsc` clean, production build succeeds
- [x] Backend: syntax OK, boots, connects to MongoDB, `/health` → `{ok:true}`
- [x] `frontend/vercel.json` SPA rewrite present
- [x] Dev-only routes (`/api/dev/dump`) auto-disabled when `NODE_ENV=production`
- [x] `?mock` / `?dump` preview modes unaffected by deploy

### Known issues to fix around launch

| Priority | Issue | Fix |
|---|---|---|
| ✅ | `VITE_STRAVA_CLIENT_SECRET` was readable in the shipped JS bundle | Done: `POST /api/auth/strava/exchange` and `/refresh` on the Go backend. Regenerate the old secret |
| 🟡 | Strava live API returns 403 "Inactive" for some endpoints | Check Strava API app status / approval in Strava settings |
| 🟡 | No rate limiting on `/api/roast/*` (Gemini quota can be drained) | Add `express-rate-limit` |
| 🟢 | Bundle ~1.1 MB (no code splitting) | Add `manualChunks` / dynamic imports |
| 🟢 | Unused files ship in build: `hero-bg.png` (14 MB), `hero-bgg.webp`, `FeatureShowcase.tsx` | Delete from `public/` |
| 🟢 | Several `public/` images are 2–3 MB | Convert to WebP (same pipeline as hero) |

---

## 2. Environment variables

### Frontend (Vercel / DO static — all `VITE_*` are public)

| Var | Value |
|---|---|
| `VITE_BACKEND_URL` | Backend base URL, e.g. `https://runwrapped-api.onrender.com` |
| `VITE_STRAVA_CLIENT_ID` | From Strava API settings |
| ~~`VITE_STRAVA_CLIENT_SECRET`~~ | Removed. Delete it from the host: every `VITE_*` value is public |
| `VITE_REDIRECT_URI` | `https://runwrapped.me/callback` (domain must match Strava callback domain) |

### Backend (Render / DO droplet)

| Var | Value |
|---|---|
| `MONGODB_URI` | Atlas SRV string (free M0 tier is fine) |
| `GEMINI_API_KEY` | Google AI Studio key |
| `NODE_ENV` | `production` |
| `STRIPE_SECRET_KEY` | (when the donation paywall ships) |
| `STRIPE_WEBHOOK_SECRET` | (when the donation paywall ships) |

### Strava app settings

- **Authorization Callback Domain**: `runwrapped.me`
- Scopes used: `activity:read_all,profile:read_all`

---

## 3. Option A — Vercel (frontend) + Render (backend) — recommended

Both support monorepos via **Root Directory**.

### Vercel (frontend)

1. New Project → import `AyushmaanSingh21/STRAVA_APP`.
2. **Root Directory**: `frontend` — framework auto-detected (Vite).
3. Env vars from table above (Production + Preview).
4. Domain: add `runwrapped.me`, follow DNS instructions at the registrar
   (usually `A 76.76.21.21` or a CNAME).

### Render (backend)

1. New → Web Service → connect the same repo.
2. **Root Directory**: `backend`.
3. Build: `npm install` · Start: `node src/server.js` (Render sets `PORT`).
4. Env vars: `MONGODB_URI`, `GEMINI_API_KEY`, `NODE_ENV=production`.
5. Health check path: `/health`.

Free-tier caveat: Render free instances **spin down after ~15 min idle**
(cold start ≈ 30–60 s on the next request). A cron ping every 10 min
(uptimerobot / cron-job.org → `/health`) keeps it warm.

### MongoDB

MongoDB Atlas **M0 (free forever, 512 MB)** is sufficient — the app only
stores users, circles, and monthly aggregates.

---

## 4. Option B — DigitalOcean

### What is actually free on DO

- ✅ **App Platform: static sites are free (up to 3)** — the Vite frontend
  qualifies, since it builds to static files.
- ❌ **App Platform dynamic services (Node) are NOT free** — from $5/mo.
- ❌ **Droplets are NOT free** — cheapest $4–6/mo (1 GB RAM).
- 🎁 **$200 / 60-day credits** for new accounts — effectively free for two
  months, then billing starts (requires a card).

### Free-forever DO recipe (hybrid)

1. **Frontend** → DO App Platform **Static Site** (free):
   - Repo → `frontend`, Build `npm run build`, Output `dist`.
   - Add the 4 `VITE_*` env vars at build time.
   - Attach `runwrapped.me` domain.
2. **Backend** → keep on **Render free tier** (or Atlas Functions/Fly.io),
   OR a $4 droplet if you want everything on DO.
3. **MongoDB** → Atlas M0 free tier (don't pay for DO Managed DB).

### Paid-everything-on-DO recipe (with credits)

- App Platform Web Service for `backend/` ($5/mo, or free during credits) +
  static frontend + DO Managed MongoDB ($15/mo — skip, use Atlas).

## 5. Can the project handle free-tier DO?

Yes — comfortably. Sizing:

| Piece | Footprint | Free-tier verdict |
|---|---|---|
| Vite SPA | ~1.1 MB JS gzipped to ~333 KB + ~400 KB images | Static hosting (free) is more than enough |
| Express API | ~90–120 MB RAM idle, CPU near zero | 512 MB droplet handles hundreds of concurrent users; it's thin I/O proxying Strava + Gemini |
| Mongo | users + circles + monthly stats | M0 512 MB fine for thousands of users |
| Gemini calls | proxy + quota | Rate-limit before launch |

Realistic free-tier stack (all $0): **DO static frontend + Render free
backend + Atlas M0 + UptimeRobot pinger**. The only true cost is $0, with
the caveat of backend cold starts.

---

## 6. Launch checklist

- [ ] Delete unused `public/hero-bg.png` (14 MB) + `hero-bgg.webp`
- [ ] Set all env vars in host dashboards
- [ ] Strava callback domain = `runwrapped.me`
- [ ] Point DNS (A/CNAME) for `runwrapped.me` (+ `www`)
- [ ] `https://runwrapped.me/health`-proxied backend check → `/health` returns ok
- [ ] Walk every page on prod: Hub, Dashboard, Wrap, Recap, Cards (yearly+monthly), Circles, CircleBoard, Roast, About
- [ ] Test real Strava login on prod domain
- [ ] (Donation paywall) Stripe Checkout route + webhook + test donation
- [ ] Remove dev noise: `?mock` links still work in prod but harmless (no backend dependency)

## 7. Stability & speed backlog

1. Move OAuth token exchange to backend; stop shipping the client secret
2. `express-rate-limit` on `/api/roast/*` and `/circles` write routes
3. Frontend code-splitting (`manualChunks`: react vendor, gsap, leaflet)
4. Error boundary at router root
5. WebP the remaining 2–3 MB images (card-bg, Rainy-Jungle, hannibal-alpine, fight-club, …)
6. `compression` middleware on Express
7. Vercel static asset caching headers (immutable for `/assets/*`)
