# UI Polish — Progress (pre-launch pass)

> Out of date: current to-dos are in [OPEN-ISSUES.md](OPEN-ISSUES.md).

*Branch: `ui-polish` (from `main` @ 243d2a7) · Paused 2026-11-26*

## Setup
- **Design skills installed (user level)** at `~/.claude/skills/`. The index,
  with sources, commits, licenses and security notes, is in
  `~/.claude/skills/_INSTALLED-SKILLS.md`.
  - `impeccable` (Paul Bakaus): polish / critique / audit commands
  - `design-taste-frontend` (Leonxlnx)
  - `ui-ux-pro-max` (nextlevelbuilder)
  - Emil Kowalski: `emil-design-eng`, the animation skills, `break-ui`, `mobile-native`
- The project also ships GSAP skills in `frontend/.claude/skills/`.
- **How to look at pages:** `cd frontend && npx vite --port 8080`, then open
  any protected page with `?mock` (for example `/wrap?mock`).
  - I took screenshots with Playwright (`playwright-core`) driving the
    installed Edge. Headless Edge's `--screenshot` freezes GSAP intros, so its
    captures aren't reliable.
  - Capture phones at 1x pixel density. Chromium caps full-page captures at
    about 16k px, so taller 2x captures repeat the page.

## Done (committed on `ui-polish`)
| Commit | What |
|---|---|
| `a177612` global | Dark `html`/`body` (no white flash or white overscroll), `theme-color`; on-brand 404 page; **Log out** (desktop nav chip + mobile menu); `logout()` also clears the cached profile and roast; removed the placeholder GA `G-XXXXXXXXXX` script and the unused Bruno Ace font; Wrap `StatBody` `<p>`→`<div>` (invalid HTML) |
| `e65f694` landing | Mobile hero: headline moved into the empty sky and enlarged, plus a **Connect Strava / Open dashboard** button on the first mobile screen; pricing title and badge no longer wrap; amber text selection, keyboard focus ring and scrollbar themed site-wide. Impeccable polish pass; detector reported only 3 advisories on existing styles |
| `03b9096` hub | Desktop grid: no orphan tile (3 across on the last row); Recap text full width on phones |
| *(WIP commit)* wrap year | `src/utils/wrapYear.ts`: wrap season starts in November, so Nov–Dec covers the current year and Jan–Oct the previous one; mock mode stays on 2025. Wrap and the yearly card fetch `getAllActivities(wrapYear)` (the card used the latest 200 activities of **any** year, labelled "#2025"); all hard-coded 2025/2026 text is now dynamic; empty-year message on the card; Wrap intro text layered above the mascot, with long names a size smaller |

## Resume here (in order)
1. **Wrap intro mascot:** confirm the dog renders. In the last capture it was
   missing, most likely because `oob-mascot-runner.png` (1.9 MB) hadn't loaded
   yet. Then apply the smaller size and position (`w-[280px] md:w-[340px]`).
   The edit failed because that `className` appears **twice** in `Wrap.tsx`
   (the intro and the finale), so target the intro one only.
2. **Image weight (big launch issue):** `frontend/public` is 63 MB and many
   PNGs are 2–13 MB each (`hero-bg.png` 13.4 MB, `new-bg-runners.png` 9.2 MB,
   the wrap scene PNGs about 2–3 MB). Convert them to WebP or AVIF at display
   size and delete the unused ones. This is why pages never reach "network
   idle" and why the mascot loads late.
3. **Recap:** empty lower half of the intro card; two "scroll" cues on one screen.
4. **Cards / Roast / Circles / CircleBoard / About:** smaller items (for
   example, show the month as "Nov 2026" instead of "2026-11"). Then a
   mobile pass on each.
5. Social preview: add an `og:image` (1200×630) to `index.html`.

## Needs the owner
- Footer **"Send Feedback"** points to the placeholder
  `mailto:your-email@example.com` (`Footer.tsx`). It needs the real address.
- Style decisions Impeccable flags but polish deliberately kept, because
  they're part of the site's identity: the "/ EYEBROW" labels above headings,
  the 01/02/03 section numbers, monospace body text, the bouncy `spring-in`
  easing and the grid-line background in `index.css`.
- Impeccable suggests `/impeccable init` (writes `PRODUCT.md`) so future
  passes have product context.
