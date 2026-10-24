# Scene-Card Design Philosophy

Born from the Great Wall distance card (`Wrap.tsx` card 02). The rule going forward:
**a number is only sticky when the card makes you *be there*.** Use this for every
cinematic analogy/scene card so they all feel like one hand drew them.

## 1. The scene, not a wallpaper
- Background is a **landscape you could stand in** (wall, mountain, ocean, city), not a texture.
- Add **two palette-matched atmosphere layers** so the image becomes a world:
  - a light source (red sun, moon, glow) sitting off-center,
  - a ground layer rising from the card's base (mist, water, sky fade) in the card's own tint.
- Wait for the artist's image — Unsplash is a placeholder until the user supplies the real asset (`/great-wall.png`).

## 2. Two dials control image legibility (`Card` in `wrapCards.tsx`)
- `bgOpacity` — how strong the artwork itself is (illustrations: ~0.45).
- `washOpacity` — the theme-tinted legibility gradient over it (full for photos, lean (~0.4–0.5) for already-soft painted art).
- Never fake "text pops" by crushing the image text illegibly — thin the wash instead.

## 3. Palette = the place's famous colors
Define a named `BOLD_THEMES` entry per scene (see `china`: parchment bg, oxblood ink
`#5B1A0E`, tea-gold `#9C5A24`). Pick the 2–3 colors the place itself is known for;
dark ink for numbers stays consistent (`ink` = what your eyes land on).

## 4. Type roles (never mix)
| Role | Font | Where |
|---|---|---|
| Big data | Anton (`font-grotesk`) | Total number only |
| Emotion / spirit of the place | 'ZCOOL XiaoWei' (`font-ink`) | the tagline + analogy figure |
| Handwritten warmth | Condiment | script accents ("kilometers", "of the wall") |
| Data plumbing | JetBrains Mono (`font-mono`, **bold** at small sizes) | eyebrows, support facts |

Small mono text must be bold, full-contrast — no `/xx` opacity, no 70% fades on data.

## 5. Copy = max 3 lines, every line carries a number
1. One identity line ("Your runs, measured against the Great Wall.") — the sentiment.
2. One figure (count-up: "5% of the wall") — the moment.
3. One support sentence that re-explains the figure in one clause — nothing more.
No lists of trivia; the emoji, the "total ·" prefix, and caveats die before shipping.

## 6. Motion rules (CSS first by default)
- One piece of lifecycle motion is enough per element: the big number gets
  `data-zoom` (scale-in) **paired with** its count-up, analogy figure count-up-only.
- CSS keyframes animate ambient fx (leaves/waves): stagger via *negative* delays so the
  scene is already alive before the card enters; blur every 3rd particle for depth; infinite loop.
- One progress bar grand finale — keep it. GSAP ScrollTrigger (`data-count`, `data-grow`,
  `data-zoom`) drives the storytelling; re-check rendering when cards move.

## Apply-it checklist
- [ ] scene palette defined in `BOLD_THEMES`
- [ ] two atmosphere layers + image via `bgImage`
- [ ] `bgOpacity` / `washOpacity` tuned and text contrast checked at `1020px` wide
- [ ] ≤3 copy lines, each with a number, mono sections bold
- [ ] one zoom + one count-up + one bar, ambient fx in pure CSS
