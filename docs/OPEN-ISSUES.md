# Open issues

Everything known and not done yet, as of 2026-11-30. Tick items off here.
Replaces the to-do lists in `UI-POLISH-PROGRESS.md`, which are now out of date.

**Blocker** = launch fails or is unsafe without it. **Soon** = fix before or
right after launch. **Later** = fine to wait.

## 1. Only you can do these

- [ ] **Blocker: new Gemini API key.** Google rejected the old one as leaked
  on 2026-11-26, so Roast and chat return 500. Put a new key in
  `backend-go/.env` and on Render, then run `test-local.ps1 -RealGemini`.
- [ ] **Blocker: Strava API plan.** Then run one real login and
  `apismoke -mode real`. Everything so far used a fake Strava built from a
  Nov 2025 export, so live response shapes are unproven.
- [ ] **Blocker: regenerate the Strava client secret, at cutover.** The old
  one is readable in any site built with the old code. If the live site uses
  the same Strava app, its login stops working when you do this.
- [ ] **Blocker: footer "Send Feedback" email.** Still
  `your-email@example.com` (`frontend/src/components/Footer.tsx`).
- [ ] **Blocker: About page photo.** Loads a stranger's GitHub avatar
  (`frontend/src/pages/About.tsx`).
- [ ] **Soon: delete `frontend/dist`** on your laptop. It is an old build that
  contains the old Strava secret (gitignored, never committed).
- [ ] **Soon: Google Analytics ID.** Nothing is tracked now; a placeholder
  script was removed from `frontend/index.html`.
- [ ] **Later: real Strava export in git history.** `strava-data-dump.json`
  has GPS start points and is in older commits. Fine while the repo is
  private. Clean the history before ever making it public.

## 2. Deployment settings

- [ ] **Blocker, Render:** add `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET`;
  set `APP_ENV=production` and `ALLOWED_ORIGINS=https://runwrapped.me`.
  Never set `STRAVA_API_BASE` or `GEMINI_API_BASE`.
- [ ] **Blocker, Vercel:** delete `VITE_STRAVA_CLIENT_SECRET`. Set
  `VITE_BACKEND_URL` (login fails without it) and
  `VITE_REDIRECT_URI=https://runwrapped.me/callback`.
- [ ] **Blocker:** run the rest of `PHASE-5-CUTOVER.md`.
- [ ] **Soon: local port 8080.** Your `VITE_REDIRECT_URI` uses it and Apache
  (`httpd`) was listening there too. Stop Apache before testing a login, or
  change the port here and in the Strava settings.

## 3. Backend

- [ ] **Blocker: MongoDB down at startup is permanent.** If the first connect
  fails, `st` stays nil and every database endpoint returns 500 until a
  restart (`cmd/server/main.go`). Seen once on 2026-11-30 when Atlas had no
  primary. Login itself does not need MongoDB. Fix: connect lazily or retry.
- [ ] **Soon: no rate limiting.** Roast and chat spend Gemini quota for anyone
  who calls them; chat needs no login at all. The login and circle-creation
  endpoints are unlimited too.
- [ ] **Soon: `/api/users/track` trusts the caller.** Anyone can post any
  Strava id and change that row's name or photo. Fix: record the user inside
  the token exchange, where Strava has confirmed who they are.
- [ ] **Later: refresh tokens live in the browser** (`localStorage`). Moving
  them to the server with a session cookie would limit the damage of any
  script injection.

## 4. Frontend

- [ ] **Soon: try the phone on a real phone.** The landing hero and Race Mode
  were only checked at phone size in a desktop browser. The hero's
  slow-device fallback has never run on a slow device.
- [ ] **Soon: social preview image.** No `og:image` in `frontend/index.html`,
  so shared links show no picture. Needs 1200 x 630.
- [ ] **Soon: developer pages are still routed.** `/data-test` and
  `/dashboard-old` in `frontend/src/App.tsx`. Remove both.
- [ ] **Soon: Race Mode speed.** The start-line stadium ran at about 30 fps on
  an Intel UHD 620 even with glow off.
- [ ] **Soon: main bundle is 337 KB gzipped.** Every page except Race Mode
  loads up front; splitting by route would shrink it.
- [ ] **Later: Race Mode extras.** Sound with a "start muted" option, and
  stage-specific scenery.
- [ ] **Later: style choices kept on purpose** that Impeccable flags: the
  "/ LABEL" lines, 01/02/03 numbers, monospace body text, bouncy easing.

## 5. Branches

- [ ] `strava-oauth-backend` (server-side Strava login) needs merging into
  `main`. Until then `main` still builds the secret into the site.
