import { useMemo, type CSSProperties, type ReactNode } from "react";
import { Leaf } from "lucide-react";

export const fmtPace = (paceMinPerKm: number) => {
  if (!paceMinPerKm || !isFinite(paceMinPerKm)) return "-";
  const m = Math.floor(paceMinPerKm);
  const s = Math.round((paceMinPerKm - m) * 60);
  return `${m}:${String(s).padStart(2, "0")}`;
};

// ---------- card shells (shared by Yearly Wrap + Monthly Recap) ----------

// Falling red maples for the Great Wall card — pure CSS, gentle depth (a few
// softened leaves blur-read as nearer/further).
const LEAF_COLORS = ["#B33A22", "#C0392B", "#D98032", "#8E2F1B"];
export const ChinaLeaves = () => {
  const leaves = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        left: (i * 61.8) % 100,
        delay: -(Math.random() * 10),
        dur: 7 + Math.random() * 5,
        size: Math.round(16 + Math.random() * 20),
        soft: i % 3 === 0,
        color: LEAF_COLORS[i % LEAF_COLORS.length],
      })),
    []
  );
  return (
    <>
      {leaves.map((l, i) => (
        <span
          key={i}
          aria-hidden
          className="absolute top-0 block"
          style={{
            left: `${l.left}%`,
            opacity: 0,
            animation: `leaf-fall ${l.dur}s linear ${l.delay}s infinite`,
            filter: l.soft ? "blur(1.5px)" : undefined,
          }}
        >
          <Leaf size={l.size} fill={l.color} color={l.color} strokeWidth={0} style={{ transform: `rotate(${(i * 137) % 360}deg)` }} />
        </span>
      ))}
    </>
  );
};

const cardBase =
  "wrap-card relative flex h-[min(84vh,700px)] shrink-0 flex-col overflow-hidden rounded-[24px] border border-white/[0.07] bg-[#141317] will-change-transform";
const cardPad = "p-6 sm:p-8 md:p-10";

// Option B (bold) card palettes. Light pastels use dark ink; `dark: true`
// themes are deep, saturated colours that use light ink instead.
export type BoldTheme = { bg: string; ink: string; sub: string; dark?: boolean };
export const BOLD_THEMES: Record<string, BoldTheme> = {
  // light pastels (dark ink)
  mint: { bg: "#B8EAD6", ink: "#0E2A22", sub: "#2C5E4E" },
  peach: { bg: "#FFD3B6", ink: "#3A1A0E", sub: "#7A3A22" },
  lavender: { bg: "#D6CCF5", ink: "#221A3A", sub: "#4A3C7A" },
  sky: { bg: "#BEE1FF", ink: "#0E2338", sub: "#2C4E70" },
  butter: { bg: "#FFE9A8", ink: "#332800", sub: "#6E5510" },
  rose: { bg: "#FBC9D8", ink: "#3A0E1E", sub: "#7A2C46" },
  aqua: { bg: "#B4E7E4", ink: "#0A2A28", sub: "#276460" },
  lilac: { bg: "#E3CFF2", ink: "#2E163A", sub: "#5C3A72" },
  sage: { bg: "#D4E7C5", ink: "#1E2A12", sub: "#47632C" },
  periwinkle: { bg: "#C9CFFB", ink: "#17193A", sub: "#3C4185" },
  yellow: { bg: "#F5C518", ink: "#2E2600", sub: "#6E5B10" },
  // Great Wall: parchment paper, oxblood ink, tea-gold — vermillion accents
  china: { bg: "#F6E8CF", ink: "#5B1A0E", sub: "#9C5A24" },
  // Fight Club: soap-bar pink, plum-black ink, fight-club pink — grunge soap
  soap: { bg: "#F9E6EE", ink: "#2E0E1A", sub: "#C33B6E" },
  // Fight Club (dark): tar-black plum, pink-cream ink — the art glows like neon
  grunge: { bg: "#170A10", ink: "#F9E6EE", sub: "#E37BA6", dark: true },
  // Pizza parlor (dark): charcoal from the art's shadows, mozzarella cream ink,
  // the art's own mustard as the accent — oven-lit
  oven: { bg: "#1C1214", ink: "#FFF3E2", sub: "#FCB230", dark: true },
  // Hannibal's Alps (dark): slate from the art's peak shadows, snow-cream ink,
  // the art's own dawn gold as the accent — high-altitude dusk
  alps: { bg: "#26222C", ink: "#F5EFE6", sub: "#FCA850", dark: true },
  // Savanna (dark): warm near-black from the art's dusk, tan-cream ink, the
  // art's coral-sunset orange as the accent — golden hour sprint
  savanna: { bg: "#1F150A", ink: "#FFEBCF", sub: "#E8825A", dark: true },
  // Heartbeat (dark): deep crimson from the art's midtone, blush-cream ink,
  // the art's coral highlight as the accent — the engine room
  pulse: { bg: "#4A0A14", ink: "#FFDFE3", sub: "#FB723C", dark: true },
  // Jungle (dark): rain-washed deep slate-green from the art's midtone, pale
  // mist cream ink, moss green as the accent — running soul in the rain
  jungle: { bg: "#10181C", ink: "#F2EFE4", sub: "#7FB069", dark: true },
  // Dream (dark): inception midnight blue, pale ice-cream ink, soft sky accent —
  // time on feet as dream levels
  dream: { bg: "#0B1020", ink: "#E8F0FF", sub: "#7BA8E8", dark: true },
  // deep / saturated (light ink)
  red: { bg: "#B5232E", ink: "#FFECEC", sub: "#F0A9AE", dark: true },
  navy: { bg: "#1C2A72", ink: "#EAF0FF", sub: "#A9B6E8", dark: true },
  emerald: { bg: "#1B5E43", ink: "#E7F6EF", sub: "#8FC8AF", dark: true },
  maroon: { bg: "#5E1B2E", ink: "#F6E3E9", sub: "#CE8FA3", dark: true },
};

export const Card = ({ index, label, accent = "#FFB84D", children, wide = false, className = "", bold, fill = false, bgImage, bgOpacity = 0.32, washOpacity = 1, bare = false }: {
  index: number; label: string; accent?: string; children: ReactNode; wide?: boolean; className?: string;
  /** Option B — set to a BOLD_THEMES key for a fully-coloured pastel card */
  bold?: keyof typeof BOLD_THEMES;
  /** fill = content spans the full card top→bottom (child controls distribution) instead of being vertically centred */
  fill?: boolean;
  /** cinematic photo backdrop for analogy cards (e.g. Great Wall, film poster) */
  bgImage?: string;
  /** backdrop strength — legibility gradient always sits above it */
  bgOpacity?: number;
  /** strength of the bgImage legibility wash laid over the photo (0–1). Painted/illustrated
   * backdrops are already soft and don't need the full darkening — lean it out. */
  washOpacity?: number;
  /** skip every decorative layer (legibility wash, diagonal texture, theme sheen/dot grid) —
   * for full-bleed artwork cards where the image IS the card. Label row + content stay. */
  bare?: boolean;
}) => {
  const theme = bold ? BOLD_THEMES[bold] : null;
  const boldStyle = theme
    ? ({
        background: theme.bg,
        color: theme.ink,
        borderColor: theme.dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)",
        ["--ink" as string]: theme.ink,
        ["--sub" as string]: theme.sub,
        ["--panel" as string]: theme.dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)",
        ["--panel-brd" as string]: theme.dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.10)",
      } as CSSProperties)
    : undefined;

  return (
    <article
      data-card
      data-bold={bold ? "" : undefined}
      className={`${cardBase} ${cardPad} ${wide ? "w-[min(96vw,1020px)]" : "w-[min(88vw,470px)]"} ${className}`}
      style={boldStyle}
    >
      {/* cinematic analogy backdrop: photo → legibility wash in the card's own
          tint → faint diagonal texture. Content stays on z-10 above it all. */}
      {bgImage && (
        <>
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: `url(${bgImage})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              opacity: bgOpacity,
              filter: "saturate(1.1)",
            }}
          />
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: theme && !bare
                ? `linear-gradient(180deg, ${theme.bg}F2 0%, ${theme.bg}B8 48%, ${theme.bg}F2 100%)`
                : "linear-gradient(180deg, rgba(20,19,23,0.88) 0%, rgba(20,19,23,0.6) 50%, rgba(20,19,23,0.92) 100%)",
              opacity: bare ? 0 : washOpacity,
            }}
          />
          {!bare && (
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.07]"
              style={{ backgroundImage: "repeating-linear-gradient(45deg, rgba(0,0,0,0.7) 0 2px, transparent 2px 14px)" }}
            />
          )}
        </>
      )}
      {theme && !bare ? (
        theme.dark ? (
          /* Deep colour: soft top light + a little bottom depth */
          <>
            <div className="pointer-events-none absolute inset-0"
              style={{ background: `radial-gradient(ellipse 90% 55% at 50% -10%, rgba(255,255,255,0.12), transparent 60%)` }} />
            <div className="pointer-events-none absolute inset-0"
              style={{ background: `linear-gradient(180deg, transparent 55%, rgba(0,0,0,0.22))` }} />
            <div className="pointer-events-none absolute inset-0 dot-grid opacity-[0.05]" />
          </>
        ) : (
          /* Light pastel: paper sheen from the top */
          <>
            <div className="pointer-events-none absolute inset-0 opacity-[0.5]"
              style={{ background: `radial-gradient(ellipse 90% 55% at 50% -10%, rgba(255,255,255,0.7), transparent 60%)` }} />
            <div className="pointer-events-none absolute inset-0 dot-grid opacity-[0.08]" />
          </>
        )
      ) : (
        /* Option A: dark card with a tinted colour wash */
        !theme && !bare ? (
          <>
            <div className="pointer-events-none absolute inset-0"
              style={{ background: `linear-gradient(160deg, ${accent}2e 0%, #141317 58%)` }} />
            <div className="pointer-events-none absolute inset-0"
              style={{ background: `radial-gradient(ellipse 80% 45% at 50% 0%, ${accent}12, transparent 70%)` }} />
          </>
        ) : null
      )}

      {/* label row */}
      <div className="relative z-10 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.3em]">
        <span style={{ color: theme ? theme.sub : accent }}>/ {String(index).padStart(2, "0")}</span>
        <span style={theme ? { color: theme.sub, opacity: 0.75 } : undefined} className={theme ? "" : "text-white/35"}>{label}</span>
      </div>
      <div className={`relative z-10 mt-6 flex flex-1 flex-col ${fill ? "" : "justify-center"}`}>{children}</div>
    </article>
  );
};

// Stat card body: big number pinned to the top, a larger refined comparison
// panel pinned to the bottom — so the vertical space actually gets used.
// unitInline = render the unit beside the number instead of on its own line.
export const StatBody = ({ bold, eyebrow, value, unit, unitInline = false, children }: {
  bold: keyof typeof BOLD_THEMES; eyebrow: string; value: ReactNode; unit: string; unitInline?: boolean; children: ReactNode;
}) => {
  const t = BOLD_THEMES[bold];
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 pt-1">
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.35em]" style={{ color: t.sub }}>{eyebrow}</p>
        {unitInline ? (
          <div className="mt-4 flex items-baseline gap-3 font-grotesk leading-[0.9] tracking-tight text-[clamp(4rem,12vh,8rem)]" style={{ color: t.ink }}>
            {value}
            <span className="font-condiment text-4xl font-normal leading-none tracking-normal md:text-6xl" style={{ color: t.sub }}>{unit}</span>
          </div>
        ) : (
          <>
            <div className="mt-4 font-grotesk leading-[0.9] tracking-tight text-[clamp(4rem,12vh,8rem)]" style={{ color: t.ink }}>{value}</div>
            <p className="mt-3 font-condiment text-4xl leading-none md:text-5xl" style={{ color: t.sub }}>{unit}</p>
          </>
        )}
      </div>
      <div className="mt-6 rounded-3xl border p-6 md:p-7" style={{ background: "var(--panel)", borderColor: "var(--panel-brd)" }}>
        {children}
      </div>
    </div>
  );
};

export const Script = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <span className={`font-condiment text-[#FFB84D] ${className}`}>{children}</span>
);

export const Label = ({ children }: { children: ReactNode }) => (
  <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-white/40">{children}</p>
);

// Distance analogy that scales with the runner. A fixed 21,196 km Great Wall
// makes every normal period read as 0.2% — demotivating and visually empty.
// Instead pick the smallest landmark above the runner's total so the bar
// always reads 15–100%+ and feels like progress. Works for yearly and monthly.
export const DISTANCE_TIERS = [
  { max: 10, label: "Lodhi Garden loops", emoji: "🌳", km: 5, blurb: "one easy loop is ~5 km" },
  { max: 25, label: "Delhi Half Marathon", emoji: "🏅", km: 21.1, blurb: "a half marathon is 21.1 km" },
  { max: 60, label: "Full marathon", emoji: "🏃", km: 42.2, blurb: "Athens is calling 🇬🇷" },
  { max: 150, label: "Delhi → Meerut", emoji: "🛣️", km: 120, blurb: "a proper road trip" },
  { max: 300, label: "Delhi → Jaipur", emoji: "🐪", km: 280, blurb: "pink city or bust" },
  { max: 800, label: "Delhi → Mumbai (by heart)", emoji: "🚂", km: 1400 / 2, blurb: "halfway down the country" },
  { max: Infinity, label: "Great Wall of China", emoji: "🏯", km: 21196, blurb: "end to end, the Gobi to the sea" },
];

export const pickDistanceAnalogy = (totalKm: number) => {
  const tier = DISTANCE_TIERS.find((t) => totalKm <= t.max) ?? DISTANCE_TIERS[0];
  const pct = (totalKm / tier.km) * 100;
  const times = totalKm / tier.km;
  return { ...tier, pct, times };
};

// Out-of-bounds mascot treatment: full opacity, black box melted away with a
// feathered mask (opaque on the subject, dissolved at the frame edges) plus a
// warm drop-shadow for the 3D pop. Works on light AND dark cards — no blend
// modes, nothing translucent.
export const OOB_FEATHER: CSSProperties = {
  WebkitMaskImage: "radial-gradient(ellipse 72% 72% at 50% 46%, black 58%, transparent 75%)",
  maskImage: "radial-gradient(ellipse 72% 72% at 50% 46%, black 58%, transparent 75%)",
};

export const OOB_SHADOW = "drop-shadow(0 22px 32px rgba(255,150,40,0.35))";
