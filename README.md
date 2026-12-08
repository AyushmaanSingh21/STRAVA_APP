<p align="center">
  <a href="https://www.runwrapped.me">
    <img src=".github/readme/img/banner.png" alt="RunWrapped: your Strava year, wrapped" width="100%" />
  </a>
</p>

<p align="center">
  <a href="https://www.runwrapped.me"><img alt="Live" src="https://img.shields.io/badge/live-runwrapped.me-FFB84D?style=for-the-badge&labelColor=0B0910" /></a>
  <img alt="Free" src="https://img.shields.io/badge/price-free%20forever-2FB67C?style=for-the-badge&labelColor=0B0910" />
  <img alt="Runs only" src="https://img.shields.io/badge/sport-runs%20only-FC4C02?style=for-the-badge&labelColor=0B0910" />
</p>

<p align="center">
  <img alt="React" src="https://img.shields.io/badge/React_18-20232A?style=flat-square&logo=react&logoColor=61DAFB" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white" />
  <img alt="Tailwind" src="https://img.shields.io/badge/Tailwind-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" />
  <img alt="three.js" src="https://img.shields.io/badge/three.js-000000?style=flat-square&logo=threedotjs&logoColor=white" />
  <img alt="GSAP" src="https://img.shields.io/badge/GSAP-0AE448?style=flat-square&logo=greensock&logoColor=black" />
  <img alt="Go" src="https://img.shields.io/badge/Go-00ADD8?style=flat-square&logo=go&logoColor=white" />
  <img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-47A248?style=flat-square&logo=mongodb&logoColor=white" />
  <img alt="Strava API" src="https://img.shields.io/badge/Strava_API-FC4C02?style=flat-square&logo=strava&logoColor=white" />
</p>

<h3 align="center">
  Spotify wraps your music. YouTube wraps your videos.<br/>
  <b>RunWrapped turns your year of running into a race you can scroll and a wall of cards you can share.</b>
</h3>

<br/>

## ▶ Watch the launch video

<p align="center">
  <a href="https://www.runwrapped.me/launch/runwrapped-launch.mp4">
    <img src=".github/readme/img/launch-preview.gif" alt="RunWrapped launch video preview" width="760" />
  </a>
  <br/>
  <sub>A silent preview. <a href="https://www.runwrapped.me/launch/runwrapped-launch.mp4"><b>Watch the full video with sound (53 s)</b></a> · or see it on <a href="https://www.runwrapped.me/#watch">the landing page</a></sub>
</p>

<br/>

## What you get

<table>
  <tr>
    <td width="50%"><img src=".github/readme/img/shot-13.jpg" alt="Race mode start: your race bib" /></td>
    <td width="50%"><img src=".github/readme/img/shot-17.jpg" alt="Every stat is a pit stop" /></td>
  </tr>
  <tr>
    <td><b>🏁 Race mode.</b> Your year (or a single month) becomes a 3D race through a stadium. You scroll, your runner runs.</td>
    <td><b>⛽ Every stat is a pit stop.</b> Total distance, longest run, fastest pace and more, each with a comparison that puts it in perspective.</td>
  </tr>
  <tr>
    <td><img src=".github/readme/img/shot-33.jpg" alt="The infinite card board" /></td>
    <td><img src=".github/readme/img/shot-41.jpg" alt="Opening a single card" /></td>
  </tr>
  <tr>
    <td><b>🃏 One endless board.</b> All your cards on an infinite canvas. Drag around, pinch or press <kbd>−</kbd> to zoom out and see the whole year.</td>
    <td><b>📲 Tap one, flex it.</b> Open any card full size and save or share it as an image, sized for stories.</td>
  </tr>
</table>

Also in the box:

- **Monthly recaps**: every month gets its own mini race and set of cards.
- **See it before you connect**: the launch video on the landing page shows the whole thing, no login needed.
- **Runs only**: rides, swims and walks are left out, so your numbers are actually about running.

<br/>

## The user journey

<p align="center"><img src=".github/readme/img/journey.png" alt="User journey: land, watch the video, connect Strava, hub, race mode, finish, card board, share" width="100%" /></p>

## Architecture

<p align="center"><img src=".github/readme/img/architecture.png" alt="Architecture: the React app on Vercel talks to Strava directly for runs and to a Go API on Render for login; the Go API stores only ids and login dates in MongoDB" width="100%" /></p>

Your runs travel **straight from Strava to your browser**, and every card is computed there. The Go API exists for two reasons: to keep the Strava client secret off the client, and to count how many runners have joined.

| Piece | Where | What it does |
|---|---|---|
| **Frontend** · `frontend/` | Vercel → [www.runwrapped.me](https://www.runwrapped.me) | Vite + React 18 + TypeScript + Tailwind. GSAP and three.js / React Three Fiber for the hero and the race. Builds every card in the browser. |
| **API** · `backend-go/` | Render → `runwrapped.onrender.com` | Go 1.27, plain `net/http`. Token exchange and refresh, runner count, image proxy, Strava webhook. |
| **Database** | MongoDB Atlas | One `users` collection: `stravaId`, `joinedAt`, `lastLogin`. Nothing else. |

<details>
<summary><b>API endpoints</b></summary>

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Liveness check (not rate limited) |
| `POST` | `/api/auth/strava/exchange` | Swap the OAuth `code` for tokens; records the login |
| `POST` | `/api/auth/strava/refresh` | Refresh an expired access token |
| `GET` | `/api/users/count` | Runner count for the landing page (cached 60 s) |
| `GET` | `/api/proxy/image` | Streams Strava-hosted images so cards can be exported (Strava's CDN blocks CORS); images only |
| `GET` `POST` | `/api/strava/webhook` | Strava push subscription; deletes the row when an athlete revokes access. Only enabled when `STRAVA_WEBHOOK_VERIFY_TOKEN` is set |

</details>

## Signing in with Strava

<p align="center"><img src=".github/readme/img/login.png" alt="Login sequence: browser authorizes with Strava, gets a code, the Go API exchanges it using the client secret, records the athlete id, and returns tokens" width="100%" /></p>

## Privacy & security

<p align="center"><img src=".github/readme/img/privacy.png" alt="What we keep (athlete id and login dates), what stays in your browser, what is never stored, and the security measures" width="100%" /></p>

- **The athlete id comes from Strava's own token response**, never from the client, so nobody can add or edit another runner's row.
- **Revoking access deletes your data.** When you disconnect RunWrapped on Strava, the webhook removes your row.
- **Per-IP rate limits** (20/min on auth, 240/min elsewhere), a CORS allow-list, and `nosniff` / `DENY` framing / strict CSP headers on the API. The frontend ships its own security headers through `vercel.json`.
- **The image proxy only returns images** (no SVG, no HTML), so it can't be abused to serve pages from our domain.
- Production dependencies audit clean (`npm audit --omit=dev`, `go vet`).

<br/>

## Run it locally

You don't need a paid Strava API app to work on the UI: the frontend has a **mock mode** with sample runs.

```bash
# frontend
cd frontend
npm install
npm run dev            # http://localhost:8080 (see vite.config.ts)
# open http://localhost:8080/dashboard?mock   → full app with sample data (?mock=off to leave)
```

For real logins, run the API too. The Go binary reads plain environment variables (it does not load `.env` itself):

| Variable | Used by | Notes |
|---|---|---|
| `STRAVA_CLIENT_ID` · `STRAVA_CLIENT_SECRET` | API | From your app at [strava.com/settings/api](https://www.strava.com/settings/api) |
| `MONGODB_URI` | API | Atlas connection string |
| `ALLOWED_ORIGINS` | API | Comma-separated, e.g. `http://localhost:8080` |
| `APP_ENV` · `PORT` | API | `development` / `production`; port defaults to `5000` |
| `STRAVA_WEBHOOK_VERIFY_TOKEN` · `STRAVA_WEBHOOK_SUBSCRIPTION_ID` | API | Optional; enables the deauthorize webhook |
| `VITE_STRAVA_CLIENT_ID` · `VITE_REDIRECT_URI` · `VITE_BACKEND_URL` | Frontend | Put them in `frontend/.env` (git-ignored) |

```powershell
# Windows: loads backend-go/.env and starts the API on :5000
powershell -ExecutionPolicy Bypass -File backend-go\scripts\run-local.ps1
```

```bash
# anywhere else
cd backend-go && go run ./cmd/server
```

### Tests

```bash
cd backend-go && go test ./...      # unit tests: OAuth, webhook, rate limiter, …
```

```powershell
# end-to-end: every endpoint over real HTTP against a fake Strava, throwaway database
powershell -ExecutionPolicy Bypass -File backend-go\scripts\test-local.ps1
```


## Deploy

| | Vercel (frontend) | Render (API) |
|---|---|---|
| Root directory | `frontend` | `backend-go` |
| Build | `vite build` → `dist` | `go build -o app ./cmd/server` |
| Start | static | `./app` |

Both redeploy on every push to `main`.

**Strava webhook** (deletes a runner's row when they revoke access):

1. Set `STRAVA_WEBHOOK_VERIFY_TOKEN` on the API to a long random string and redeploy.
2. Register the subscription (the API must be awake: Strava expects a reply within 2 s):
   ```bash
   curl -X POST https://www.strava.com/api/v3/push_subscriptions \n     -F client_id=YOUR_CLIENT_ID -F client_secret=YOUR_CLIENT_SECRET \n     -F callback_url=https://YOUR_API/api/strava/webhook \n     -F verify_token=YOUR_VERIFY_TOKEN
   ```
3. Set `STRAVA_WEBHOOK_SUBSCRIPTION_ID` to the returned `id`, so events from any other subscription are ignored.

## Repo layout

```
STRAVA_APP/
├─ frontend/                 React app (Vercel)
│  ├─ src/pages/             Index (landing), Hub, Wrap (card board), Recap, Cards
│  ├─ src/race/              race mode: 3D stadium, pit stops, finish line
│  ├─ src/hero/              the landing page 3D track
│  ├─ src/components/        wrap cards, launch video, tip jar, …
│  └─ public/launch/         the launch video
├─ backend-go/               Go API (Render)
│  ├─ cmd/server/            entry point and routes
│  ├─ cmd/apismoke/          end-to-end endpoint checks
│  ├─ cmd/fakestrava/        fake Strava for local testing
│  └─ internal/              handlers, httpx (CORS, rate limit, headers), store, strava
├─ scripts/launch-video/     how the launch video was recorded, frame by frame
├─ scripts/readme/           renders the diagrams in this README
└─ .github/readme/           diagram sources and README images
```

## Strava

RunWrapped uses the [Strava API](https://developers.strava.com) under its API agreement: read-only access, **runs only**, nothing sold, and data deleted when an athlete revokes access. It is free and will stay free; Strava data is never put behind a paywall.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/img/powered-by-strava-white.svg" />
  <img src=".github/readme/img/powered-by-strava-black.svg" alt="Powered by Strava" height="18" />
</picture>

RunWrapped is an independent project and is not affiliated with or endorsed by Strava.

## Support the project

Liked your wrap? No pressure, honestly. RunWrapped costs a Strava API subscription to keep running, and tips help cover it. Nothing is locked behind them.

<p>
  <a href="https://buymeacoffee.com/ayushmaansingh"><img alt="Buy me a coffee" src="https://img.shields.io/badge/Buy_me_a_coffee-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black" /></a>
  <img alt="UPI" src="https://img.shields.io/badge/UPI-ayushmaansingh021%40okaxis-FFB84D?style=for-the-badge&labelColor=0B0910" />
</p>

Or use the tip jar in the bottom-right corner of [the site](https://www.runwrapped.me).

## Credits

- Built by [@AyushmaanSingh21](https://github.com/AyushmaanSingh21).
- Launch video music by **Cruen**.
- Run data from Strava. Everything else, from the race to the cards to the mascot, made for RunWrapped.

<p align="center"><sub>Made for runners who want to see their year. 🏃‍♂️🧡</sub></p>
