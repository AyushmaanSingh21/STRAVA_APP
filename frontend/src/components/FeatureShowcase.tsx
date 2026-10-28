import { useRef, type CSSProperties, type ReactNode } from "react";
import { gsap, useGSAP } from "@/lib/gsap";
import { Flame, Trophy } from "lucide-react";

/**
 * Auto-scrolling showcase of mini feature cards, same seamless loop trick as
 * the Marquee ticker: two identical tracks, GSAP xPercent wrap. Hover pauses.
 * Cards wear the same matte navy texture as the wrap deck (top light, dot
 * grid, diagonal weave) with red/green/purple/gold accents.
 */

const CARD_SHELL: CSSProperties = {
  background: "linear-gradient(180deg, #1C2A72 0%, #131C4E 100%)",
  color: "#EAF0FF",
  borderColor: "rgba(255,255,255,0.09)",
};

const SHIM = (
  <>
    <div
      className="pointer-events-none absolute inset-0"
      style={{ background: "radial-gradient(ellipse 90% 55% at 50% -10%, rgba(255,255,255,0.12), transparent 60%)" }}
    />
    <div
      className="pointer-events-none absolute inset-0"
      style={{ background: "linear-gradient(180deg, transparent 55%, rgba(0,0,0,0.22))" }}
    />
    <div className="dot-grid pointer-events-none absolute inset-0 opacity-[0.05]" />
    <div
      className="pointer-events-none absolute inset-0 opacity-[0.07]"
      style={{ backgroundImage: "repeating-linear-gradient(45deg, rgba(0,0,0,0.7) 0 2px, transparent 2px 14px)" }}
    />
  </>
);

const INK = "#EAF0FF";
const SUB = "#A9B6E8";
const GOLD = "#FFB84D";
const RED = "#FF6B6B";
const GREEN = "#2EBD85";
const PURPLE = "#8E7BE8";

const Card = ({ children }: { children: ReactNode }) => (
  <div
    className="showcase-card relative h-[330px] w-[270px] shrink-0 overflow-hidden rounded-[24px] border p-5"
    style={CARD_SHELL}
  >
    {SHIM}
    <div className="relative z-10 flex h-full flex-col">{children}</div>
  </div>
);

const FeatureShowcase = () => {
  const container = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const tracks = gsap.utils.toArray<HTMLElement>(".showcase-track");
      gsap.set(tracks, { xPercent: 0 });
      const tween = gsap.to(tracks, {
        xPercent: -100,
        ease: "none",
        duration: 40,
        repeat: -1,
      });
      container.current?.addEventListener("mouseenter", () => tween.pause());
      container.current?.addEventListener("mouseleave", () => tween.play());
    },
    { scope: container }
  );

  const Track = () => (
    <div className="showcase-track flex shrink-0 gap-5 pr-5">
      {/* Year wrapped — gold */}
      <Card>
        <p className="font-mono text-[10px] uppercase tracking-[0.3em]" style={{ color: SUB }}>
          / year wrapped
        </p>
        <p className="mt-3 font-grotesk text-[56px] leading-none" style={{ color: GOLD }}>
          1,204
        </p>
        <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.2em]" style={{ color: SUB }}>
          km in 2025
        </p>
        <div className="mt-auto flex h-16 items-end gap-1.5">
          {[35, 55, 40, 70, 45, 85, 60, 95, 50, 75, 40, 100].map((h, i) => (
            <div
              key={i}
              className="w-3 rounded-t"
              style={{
                height: `${h}%`,
                background: `linear-gradient(to top, rgba(255,184,77,0.15), ${GOLD})`,
              }}
            />
          ))}
        </div>
        <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: SUB }}>
          Every km, counted
        </p>
      </Card>

      {/* Monthly recap — purple */}
      <Card>
        <p className="font-mono text-[10px] uppercase tracking-[0.3em]" style={{ color: SUB }}>
          / monthly recap
        </p>
        <p className="mt-3 font-grotesk text-3xl uppercase leading-none" style={{ color: PURPLE }}>
          Oct · recap
        </p>
        <div className="mt-4 grid grid-cols-7 gap-[5px]">
          {Array.from({ length: 31 }, (_, d) => (
            <span
              key={d}
              className="aspect-square rounded-[3px]"
              style={
                [0, 3, 5, 8, 10, 14, 17, 21, 24, 27].includes(d)
                  ? { backgroundColor: PURPLE, boxShadow: "0 0 6px rgba(142,123,232,0.55)" }
                  : { backgroundColor: "rgba(255,255,255,0.09)" }
              }
            />
          ))}
        </div>
        <p className="mt-auto font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: SUB }}>
          10 active days · 4 streak
        </p>
      </Card>

      {/* Circles battle — green + medals */}
      <Card>
        <div className="flex items-center justify-between">
          <p className="font-mono text-[10px] uppercase tracking-[0.3em]" style={{ color: SUB }}>
            / circles
          </p>
          <Trophy className="h-4 w-4" style={{ color: GREEN }} />
        </div>
        <div className="mt-4 flex items-end justify-center gap-3">
          {[
            { h: "h-14", c: "#C9D2E0", n: "P" },
            { h: "h-20", c: "#FFC53D", n: "A" },
            { h: "h-10", c: "#E29A5A", n: "K" },
          ].map((s, i) => (
            <div key={i} className="flex w-11 flex-col items-center gap-1.5">
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full font-grotesk text-xs text-[#131C4E]"
                style={{ backgroundColor: s.c }}
              >
                {s.n}
              </span>
              <div
                className="w-full rounded-t-lg"
                style={{ height: s.h, backgroundColor: s.c, boxShadow: "inset 0 2px 0 rgba(255,255,255,0.35)" }}
              />
            </div>
          ))}
        </div>
        <p className="mt-auto font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: SUB }}>
          Add friends · battle on stats
        </p>
      </Card>

      {/* Share card — red + gold tiles on navy */}
      <Card>
        <p className="font-mono text-[10px] uppercase tracking-[0.3em]" style={{ color: SUB }}>
          / share card
        </p>
        <div className="mt-3 flex items-center gap-2.5">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-full border-2 font-grotesk text-sm"
            style={{ borderColor: "#FFC53D", backgroundColor: "#2D3B8E", color: INK }}
          >
            A
          </div>
          <div>
            <p className="font-grotesk text-xs uppercase leading-none" style={{ color: INK }}>
              Ayushmaan
            </p>
            <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.2em]" style={{ color: SUB }}>
              @ayushmaanruns
            </p>
          </div>
        </div>
        <div className="mt-3.5 grid grid-cols-2 gap-2">
          {[
            { label: "Runs", v: "12", bg: "#FF6B6B", tx: "#2E0E10" },
            { label: "Km", v: "102", bg: "#FFC53D", tx: "#3A2A00" },
            { label: "Cals", v: "7.2k", bg: "#2EBD85", tx: "#0A2A1C" },
            { label: "Mins", v: "585", bg: "#8E7BE8", tx: "#1E1638" },
          ].map((t) => (
            <div
              key={t.label}
              className="rounded-xl px-3 py-2"
              style={{ backgroundColor: t.bg, boxShadow: "inset 0 1px 0 rgba(255,255,255,0.35)" }}
            >
              <p className="font-mono text-[9px] uppercase tracking-[0.15em] opacity-70" style={{ color: t.tx }}>
                {t.label}
              </p>
              <p className="font-grotesk text-base leading-none" style={{ color: t.tx }}>
                {t.v}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-auto font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: SUB }}>
          Instagram-ready, one tap
        </p>
      </Card>

      {/* Roast — red */}
      <Card>
        <div className="flex items-center justify-between">
          <p className="font-mono text-[10px] uppercase tracking-[0.3em]" style={{ color: SUB }}>
            / ai roast
          </p>
          <Flame className="h-4 w-4" style={{ color: RED }} />
        </div>
        <p className="mt-5 font-condiment text-2xl leading-snug" style={{ color: RED }}>
          "Your fastest split was powered entirely by a chasing dog."
        </p>
        <p className="mt-auto font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: SUB }}>
          Brutally honest · Playfully mean
        </p>
      </Card>

      {/* Consistency — green */}
      <Card>
        <p className="font-mono text-[10px] uppercase tracking-[0.3em]" style={{ color: SUB }}>
          / consistency
        </p>
        <p className="mt-3 font-grotesk text-[56px] leading-none" style={{ color: GREEN }}>
          47
        </p>
        <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.2em]" style={{ color: SUB }}>
          day streak, keep going
        </p>
        <div className="mt-auto flex gap-1.5">
          {Array.from({ length: 12 }, (_, d) => (
            <span
              key={d}
              className="h-8 flex-1 rounded-full"
              style={{ backgroundColor: d < 9 ? GREEN : "rgba(255,255,255,0.09)" }}
            />
          ))}
        </div>
        <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: SUB }}>
          Show up, every day
        </p>
      </Card>
    </div>
  );

  return (
    <div ref={container} className="relative">
      <div className="marquee-mask overflow-hidden py-10 md:py-14">
        <div className="flex w-max">
          <Track />
          <Track />
        </div>
      </div>
    </div>
  );
};

export default FeatureShowcase;
