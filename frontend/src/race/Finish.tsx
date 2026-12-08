import { useEffect, useMemo, useState } from "react";
import PoweredByStrava from "@/components/PoweredByStrava";
import { Link } from "react-router-dom";
import { race } from "./progress";
import { openTipJar } from "@/components/TipJar";

const ACCENT = "#FFB84D";
const COLORS = ["#FFB84D", "#8E7BE8", "#F4F1EA", "#E4572E", "#2FB67C", "#3D7DD8"];

type Props = {
  name: string; label: string; noun: string; totalKm: number; hours: number; runs: number;
  /** main button, e.g. the card board */
  primary: { to: string; text: string };
  /** extra quiet links under it */
  links?: { to: string; text: string }[];
};

/** Shown once the runner crosses the finish line (end of the scroll). */
const Finish = ({ name, label, noun, totalKm, hours, runs, primary, links = [] }: Props) => {
  const [done, setDone] = useState(false);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const crossed = race.current > 0.985;
      setDone((d) => (d !== crossed ? crossed : d));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const confetti = useMemo(
    () => Array.from({ length: 70 }, (_, i) => ({
      left: (i * 37.3) % 100,
      delay: (i % 14) * 0.08,
      dur: 2.2 + ((i * 13) % 10) / 10,
      rot: (i * 47) % 360,
      color: COLORS[i % COLORS.length],
      w: 6 + (i % 3) * 3,
    })),
    [],
  );

  if (!done) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center px-5">
      <style>{`@keyframes rw-fall{0%{transform:translateY(-12vh) rotate(0)}100%{transform:translateY(112vh) rotate(720deg)}}
@keyframes rw-pop{0%{opacity:0;transform:translateY(24px) scale(.96)}100%{opacity:1;transform:none}}`}</style>
      {confetti.map((c, i) => (
        <span
          key={i}
          className="absolute top-0 block"
          style={{
            left: `${c.left}%`, width: c.w, height: c.w * 1.6, background: c.color, rotate: `${c.rot}deg`,
            animation: `rw-fall ${c.dur}s cubic-bezier(.2,.6,.4,1) ${c.delay}s both`,
          }}
        />
      ))}

      <div
        className="pointer-events-auto w-full max-w-lg rounded-[28px] border border-white/10 bg-[#141317] p-8 text-center md:p-10"
        style={{ animation: "rw-pop .7s cubic-bezier(.16,1,.3,1) both" }}
      >
        <p className="font-mono text-[11px] uppercase tracking-[0.35em]" style={{ color: ACCENT }}>{label} · official finisher</p>
        <h2 className="mt-3 font-grotesk text-6xl uppercase leading-[0.9] tracking-tight text-white md:text-7xl">
          {name}<span style={{ color: ACCENT }}>.</span>
        </h2>
        <p className="mt-2 font-condiment text-4xl" style={{ color: ACCENT }}>you ran the whole {noun}.</p>

        <div className="mt-7 grid grid-cols-3 divide-x divide-white/10 rounded-2xl border border-white/10 py-4">
          {[[totalKm.toFixed(0), "km"], [String(hours), "hours"], [String(runs), "runs"]].map(([v, l]) => (
            <div key={l}>
              <p className="font-grotesk text-4xl leading-none text-white">{v}</p>
              <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.25em] text-white/50">{l}</p>
            </div>
          ))}
        </div>

        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link
            to={primary.to}
            className="rounded-full whitespace-nowrap px-5 py-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#0B0910] transition-transform duration-150 hover:scale-[1.03] active:scale-[0.97]"
            style={{ background: ACCENT }}
          >
            {primary.text}
          </Link>
          <button
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="whitespace-nowrap rounded-full border border-white/15 px-5 py-3.5 font-mono text-[11px] uppercase tracking-[0.18em] text-white/80 transition-colors hover:border-[#FFB84D] hover:text-[#FFB84D]"
          >
            Run it again
          </button>
        </div>
        {links.length > 0 && (
          <div className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2">
            {links.map((l) => (
              <Link key={l.to + l.text} to={l.to} className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/55 underline underline-offset-4 transition-colors hover:text-[#FFB84D]">
                {l.text}
              </Link>
            ))}
          </div>
        )}
        <button
          onClick={openTipJar}
          className="mt-6 font-mono text-[11px] text-white/45 transition-colors hover:text-[#FFB84D]"
        >
          Enjoyed the race? <span className="underline decoration-white/25 underline-offset-4">Buy the race crew a coffee ☕</span>
        </button>
        <div className="mt-5 flex justify-center"><PoweredByStrava /></div>
      </div>
    </div>
  );
};

export default Finish;
