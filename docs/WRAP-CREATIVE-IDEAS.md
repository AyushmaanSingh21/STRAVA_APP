# Wrap as a Journey — creative directions (yearly + monthly)

Small doc, big picture: right now Wrap is 20 beautiful but flat cards — every stat gets the same
weight, so nothing feels like a *trip*. These ideas turn it into a journey with a start, middle,
and payoff. Pick 2–3 per milestone; all reuse the existing `Card` / `StatBody` / GSAP engine.

## What just got fixed (Wrap.tsx)

- **`kilometers` overlap:** `StatBody` number used `leading-[0.78]` with the script unit glued on at
  `mt-1`, so the condiment font collided with descenders (your screenshot). Now `leading-[0.9]`,
  unit at `mt-3 leading-none`, number clamped to `12vh/8rem` so 4-digit years don't overflow.
- **Great Wall problem:** fixed 21,196 km denominator made every real year read `0.23% conquered`
  + "only 21,147 km to go 🥟" (wrong emoji, demotivating). Replaced with `pickDistanceAnalogy()` —
  7 tiers (Lodhi loops → half → full marathon → Delhi-Meerut → Delhi-Jaipur → half-country →
  Great Wall). 48.6 km now reads **"1.2× Full marathon — smashed"** with a progress bar that
  actually fills. Same pattern should be copied to calories (slices are fine) and elevation
  (Qutub Minar already scales well).

## Journey framing (applies to yearly + monthly)

1. **Three acts, not twenty cards.** Group the track: Act I "The Start" (intro, first run, early
   habit), Act II "The Grind" (distance, time, elevation, streaks, peak month), Act III "The Proof"
   (longest, fastest, animal, hall of fame, finale). Visual cue: background hue shifts per act
   (dawn navy → day pastels → dusk maroon/emerald) via the existing Starfield + gradient overlays.
   Cheap: interpolate overlay opacity on `onUpdate` progress.
2. **A route line that draws itself.** Thin SVG path along the bottom progress dots that draws
   (stroke-dashoffset tied to scroll progress) as you advance — "you are here" runner dot at the
   head. Monthly version: 30 tick marks, run days filled.
3. **Chapter title cards between acts.** One-line interstitials ("…then June happened.") — 2 extra
   `Card`s, huge narrative payoff, near-zero code.

## Data storytelling upgrades

4. **Tiered analogies everywhere** (copy the distance fix): time → "X Inceptions" is fine above
   10h, but below that use "Y football matches / Delhi Metro end-to-end rides"; calories → keep
   pizza below 20k, switch to "thalis" / "marathon fuelling gels" above; elevation → Qutub below
   1km, "Everest Base Camp (5,364m)" above. Rule: the comparison number should land in 15–300%.
5. **Personal records as headlines, not tiles.** Fastest/longest cards get the run *name*, date,
   and map chip pulled forward ("Race day! Airtel Delhi Half — Nov 2") instead of burying it.
6. **Streak story > total story for monthly.** Monthly recap's hero stat should be active-days +
   best streak, not raw km — keeps casual friends engaged (same logic as the Circles metric plan).
7. **"You vs last month" deltas.** One line per recap card ("+12.4 km vs Aug ▲") — free if
   `MonthlyStat` history exists, and it's the strongest re-open hook.

## Animation / UI (small, GSAP-native)

8. **Counters already exist (`data-count`) — add odometer easing** (`power4.out`, 2s) + comma
   grouping so 1,200 km rolls satisfyingly. Progress bars (`data-grow`) should animate width +
   shimmer once, not just fill.
9. **Map reveal:** epic-run card's `RunMapViz` path draws on enter (existing polyline → animate
   stroke-dashoffset via ScrollTrigger `containerAnimation`). First-run card gets the same.
10. **Parallax per card:** background washes drift at 0.3× scroll speed; foreground at 1×. Two
    `gsap.to` lines in the existing `useGSAP` block.
11. **Reduced-motion + mobile first:** every new animation goes inside the existing
    `(prefers-reduced-motion: no-preference)` gate; test recap at 360px — stack analogy panels
    under the number, never beside.
12. **Finale payoff:** finale card gets confetti burst (canvas, ~40 particles, once) + "Share my
    card" CTA that deep-links `/cards?month=` for monthly or yearly summary. The share *is* the
    retention loop.
