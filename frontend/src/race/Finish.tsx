import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { race } from "./progress";

const ACCENT = "#FFB84D";
const COLORS = ["#FFB84D", "#8E7BE8", "#F4F1EA", "#E4572E", "#2FB67C", "#3D7DD8"];

type Props = { name: string; year: number; totalKm: number; hours: number; runs: number };

/** Shown once the runner crosses the finish line (end of the scroll). */
const Finish = ({ name, year, totalKm, hours, runs }: Props) => {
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
        className="pointer-events-auto w-full max-w-lg rounded-[28px] border border-white/10 bg-[#0E0D13]/90 p-8 text-center backdrop-blur-md md:p-10"
        style={{ animation: "rw-pop .7s cubic-bezier(.16,1,.3,1) both" }}
      >
        <p className="font-mono text-[11px] uppercase tracking-[0.35em]" style={{ color: ACCENT }}>{year} · official finisher</p>
        <h2 className="mt-3 font-grotesk text-6xl uppercase leading-[0.9] tracking-tight text-white md:text-7xl">
          {name}<span style={{ color: ACCENT }}>.</span>
        </h2>
        <p className="mt-2 font-condiment text-4xl" style={{ color: ACCENT }}>you ran the whole year.</p>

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
            to="/cards"
            className="rounded-full whitespace-nowrap px-5 py-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#0B0910] transition-transform duration-150 hover:scale-[1.03] active:scale-[0.97]"
            style={{ background: ACCENT }}
          >
            Get finisher card
          </Link>
          <button
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="whitespace-nowrap rounded-full border border-white/15 px-5 py-3.5 font-mono text-[11px] uppercase tracking-[0.18em] text-white/80 transition-colors hover:border-[#FFB84D] hover:text-[#FFB84D]"
          >
            Run it again
          </button>
          <Link
            to="/wrap"
            className="whitespace-nowrap rounded-full border border-white/15 px-5 py-3.5 font-mono text-[11px] uppercase tracking-[0.18em] text-white/80 transition-colors hover:border-[#FFB84D] hover:text-[#FFB84D]"
          >
            Card view
          </Link>
        </div>
      </div>
    </div>
  );
};

export default Finish;
