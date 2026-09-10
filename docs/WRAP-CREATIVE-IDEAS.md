# Wrap creative ideas — cinematic analogy cards (yearly + monthly)

Direction: every stat card earns its own movie-poster moment. The analogy stops being a footnote
panel and becomes the card — photo backdrop, texture, oversized type. No act structure; the
existing 20-card track stays as-is. All ideas reuse `Card` / `StatBody` / GSAP.

## Shipped in Wrap.tsx (flagships: distance + time)

- **`Card` gains `bgImage` + `bgOpacity` props.** Layers, bottom to top: photo (`cover`, center,
  `saturate(1.1)`) → legibility wash in the card's own tint
  (`linear-gradient(180deg, tintF2 → tintB8 → tintF2)`, dark cards get a black equivalent) →
  faint diagonal texture (`repeating-linear-gradient 45deg`, 7% opacity) → existing sheen +
  `dot-grid` → content on `z-10`. If the image 404s offline, the solid pastel is still the card.
- **Distance (mint):** Great Wall photo (`Unsplash 1508804185872`, 28% opacity) under the mint
  wash. Analogy type scaled up to hero: `text-5xl/6xl` number + `condiment 3xl/4xl` script word,
  label at `text-xs tracking-[0.3em]`, thicker progress bar (`h-2.5`, `mt-5`).
- **Time (sky):** Inception poster as backdrop (22% — deliberately lower, poster is high-contrast)
  + enlarged poster thumb (`h-20 w-14`, shadow) + analogy rebuilt as hero type ("4.2× dream runs",
  `text-5xl/6xl`) with eyebrow label "The Inception index" instead of the small mono sentence.
- **Type-scale rule going forward:** hero stat stays biggest; analogy number is second-biggest
  (`5xl/6xl` grotesk + `3xl/4xl` condiment kicker); explainer mono is smallest with
  `leading-relaxed` so it never collides. Unit script (`kilometers`, `calories`) sits at
  `mt-3 leading-none` — the earlier overlap fix.

## Rollout to the remaining analogy cards (same recipe)

- **Calories (peach):** pizza-slice close-up photo, 25% opacity; hero "87 slices earned"; keep
  "≈ 11 whole pizzas 🇮🇹" as the mono subline. Tier above 20k cal → "thalis" copy variant.
- **Longest (butter):** bridge photo for <15 km tier, marathon finish-line photo for 15 km+;
  hero is already tiered (`× the bridge` / `× a marathon`) — just scale to `5xl/6xl` to match.
- **Elevation (mint):** Qutub Minar photo below 1 km total, mountain-ridge photo above; hero
  "6.8× the tower" already scales well.
- **Fastest (maroon, dark card):** night-track photo at ~30% + dark wash; hero pace stays,
  "outrun a T-Rex" line gets the condiment treatment.
- Keep one texture per card max (diagonal *or* dots, not both loud) and one photo each —
  restraint is what keeps pastels readable.

## Patterns & backgrounds (system, not one-offs)

- Light pastels: photo (20–30%) + tint wash + diagonal 7% + existing `dot-grid` 8%. Dark cards:
  photo (~30%) + black wash + `dot-grid` 5%. One formula, every card.
- Panels (`StatBody` bottom box) get `backdrop-blur-[1px]` where they sit over photos (time card
  already does) so text never shimmers against detail.
- New photos must be muted/gradient-friendly (landscapes, posters at low opacity) — never white
  backgrounds, never high-frequency detail behind the hero number.

## Animation (keep, extend)

- Odometer counters (`data-count`, `power4.out`, ~2s) + progress bars (`data-grow`) with a single
  shimmer pass on enter — already wired to `containerAnimation`, just keep using both attributes
  on every new hero number.
- Map-path draw on epic-run + first-run cards (polyline `stroke-dashoffset` via ScrollTrigger).
- Per-card parallax: washes at 0.3×, foreground at 1× — two lines in the existing `useGSAP` block.
- Everything stays inside the `(prefers-reduced-motion: no-preference)` gate; finale keeps the
  one-shot confetti + "Share my card" deep-link (`/cards?month=`).
- Monthly recap inherits all of this free: same `Card`/`StatBody`, fewer cards, hero stat is
  active-days/streak instead of raw km.
