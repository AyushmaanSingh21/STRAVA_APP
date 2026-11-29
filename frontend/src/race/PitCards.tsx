import { useEffect, useRef } from "react";
import { Card, StatBody, BOLD_THEMES } from "@/components/wrapCards";
import { race } from "./progress";
import type { Chapter } from "./chapters";

/**
 * Pit-stop presentation: the chapter's card, in the same Card/StatBody design
 * as the Wrap page, rises in while the runner is stopped at its billboard.
 * Opacity/transform are written straight from race.focus every frame (pure
 * function of scroll), so scrubbing back and forth can never desync it.
 */
const PitCards = ({ chapters }: { chapters: Chapter[] }) => {
  const refs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      refs.current.forEach((el, i) => {
        if (!el) return;
        const f = race.stop === i ? race.focus : 0;
        el.style.opacity = String(f);
        el.style.visibility = f < 0.01 ? "hidden" : "visible";
        // Rise + settle; a touch of blur while arriving reads as depth, not glitch.
        el.style.transform = `translate3d(0, ${(1 - f) * 48}px, 0) scale(${0.94 + 0.06 * f})`;
        el.style.filter = f < 0.98 ? `blur(${(1 - f) * 6}px)` : "none";
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [chapters]);

  return (
    <div className="pointer-events-none fixed inset-0 z-20">
      {chapters.map((c, i) => {
        const theme = BOLD_THEMES[c.theme];
        // Desktop: the card stands on its billboard's side of the screen.
        // Phones: centred under the top bar.
        const side = c.side === 1 ? "md:left-auto md:right-[7vw]" : "md:left-[7vw]";
        return (
          <div
            key={c.id}
            ref={(el) => (refs.current[i] = el)}
            className={`absolute left-1/2 top-[92px] md:top-1/2 ${side}`}
            style={{ opacity: 0, visibility: "hidden", willChange: "transform, opacity" }}
          >
            {/* centring lives here: the outer element's transform is driven per frame */}
            <div className="-translate-x-1/2 md:translate-x-0 md:-translate-y-1/2">
              <Card index={i + 1} label={c.gantry} bold={c.theme} className="!h-auto !w-[min(88vw,430px)] shadow-[0_40px_90px_-30px_rgba(0,0,0,0.85)]">
                <StatBody bold={c.theme} eyebrow={c.kicker} value={c.big.length > 5 ? <span className="whitespace-nowrap text-[0.62em]">{c.big}</span> : c.big} unit={c.unit ?? ""} unitInline={!!c.unit && c.big.length <= 5}>
                  <p className="font-grotesk text-2xl uppercase leading-[1] tracking-tight md:text-3xl" style={{ color: theme.ink }}>
                    {c.title}
                  </p>
                  <p className="mt-2.5 font-mono text-xs leading-relaxed md:text-sm" style={{ color: theme.sub }}>
                    {c.note}
                  </p>
                </StatBody>
              </Card>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default PitCards;
