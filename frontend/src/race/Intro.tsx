import type React from "react";
import { Link } from "react-router-dom";
import { useRef } from "react";
import { gsap, useGSAP } from "@/lib/gsap";

const ACCENT = "#FFB84D";

type Props = {
  name: string;
  /** "2025" or "June 2025" */
  label: string;
  /** "season" for the year, "month" for a month */
  noun: string;
  skipTo: string;
  /** optional row under the start button, e.g. month switcher */
  extra?: React.ReactNode;
  runs: number;
  km: number;
  hours: number;
  days: number;
  wave: string;
  started: boolean;
  onStart: () => void;
};

/** Barcode-ish stripes generated from the bib number, so every bib differs. */
const Barcode = ({ seed }: { seed: number }) => {
  const bars = Array.from({ length: 22 }, (_, i) => ((seed * (i + 7) * 2654435761) >>> 0) % 3 + 1);
  return (
    <div className="flex h-10 items-stretch gap-[2px]">
      {bars.map((w, i) => <span key={i} className="bg-[#0B0910]" style={{ width: w }} />)}
    </div>
  );
};

/**
 * Pre-race: the runner's bib, generated from their season, and the start
 * button. After start the bib lifts away and a "scroll to run" hint shows.
 */
const Intro = ({ name, label, noun, skipTo, extra, runs, km, hours, days, wave, started, onStart }: Props) => {
  const root = useRef<HTMLDivElement>(null);
  const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

  useGSAP(() => {
    gsap.from(".bib", { y: 40, rotate: -6, autoAlpha: 0, duration: 1.1, ease: "power4.out" });
    gsap.from(".bib-cta", { y: 16, autoAlpha: 0, duration: 0.7, delay: 0.45, ease: "power3.out" });
  }, { scope: root });

  useGSAP(() => {
    if (!started) return;
    gsap.timeline()
      .to(".bib", { y: -window.innerHeight * 0.75, rotate: 9, scale: 0.85, duration: 1.1, ease: "power3.in" })
      .to(".bib-cta", { autoAlpha: 0, y: 12, duration: 0.3 }, 0)
      .set(".bib-wrap", { display: "none" })
      .fromTo(".race-hint", { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.6 }, "-=0.2")
      .to(".race-hint", { autoAlpha: 0, duration: 0.6, delay: 4.5 });
  }, { scope: root, dependencies: [started] });

  const bibNo = String(runs).padStart(4, "0");

  return (
    <div ref={root} className="pointer-events-none fixed inset-0 z-30">
      <div className="bib-wrap absolute inset-0 flex flex-col items-center justify-center gap-10 bg-black/35 px-5">
        {/* The bib */}
        <div className="bib w-[min(92vw,560px)] -rotate-2 overflow-hidden rounded-[18px] bg-[#F4F1EA] text-[#0B0910] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]">
          <div className="relative px-7 pb-4 pt-5" style={{ background: ACCENT }}>
            {/* safety pins */}
            {["left-3", "right-3"].map((pos) => (
              <span key={pos} className={`absolute top-3 ${pos} h-3 w-3 rounded-full border-2 border-[#0B0910]/50 bg-white/70`} />
            ))}
            <p className="text-center font-grotesk text-3xl uppercase leading-none tracking-tight md:text-4xl">{name}</p>
            <p className="mt-2 text-center font-mono text-[10px] uppercase tracking-[0.35em] md:text-[11px]">
              RunWrapped {label} · {noun} finisher
            </p>
          </div>
          <div className="px-7 pb-6 pt-5">
            <div className="flex items-start justify-between">
              <span className="rounded-md border-2 border-[#0B0910] px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.2em]">
                Wave <b className="ml-1 text-sm">{wave}</b>
              </span>
              <Barcode seed={runs || 1} />
            </div>
            <p className="mt-2 text-center font-grotesk text-[clamp(5.5rem,22vw,9rem)] leading-[0.85] tracking-tight">{bibNo}</p>
            <p className="mt-2 text-center font-mono text-[11px] uppercase tracking-[0.45em]">runs this {noun}</p>
            <div className="mt-5 flex items-center justify-between border-t-2 border-dashed border-[#0B0910]/25 pt-4 font-mono text-[11px] uppercase tracking-[0.15em]">
              <span><b className="font-grotesk text-xl tracking-tight">{Math.round(km)}</b> km</span>
              <span><b className="font-grotesk text-xl tracking-tight">{hours}</b> hours</span>
              <span><b className="font-grotesk text-xl tracking-tight">{days}</b> days out</span>
            </div>
          </div>
        </div>

        <div className="bib-cta pointer-events-auto flex flex-col items-center gap-3">
          <button
            onClick={onStart}
            className="rounded-full px-10 py-4 font-grotesk text-2xl uppercase tracking-wide text-[#0B0910] shadow-[0_10px_30px_-10px_rgba(255,184,77,0.8)] transition-transform duration-150 hover:scale-[1.03] active:scale-[0.97]"
            style={{ background: ACCENT }}
          >
            Start the run
          </button>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-white/55">Your {label}, one lap of the course</p>
          {extra}
          <Link to={skipTo} className="font-mono text-[11px] uppercase tracking-[0.25em] text-white/45 underline underline-offset-4 hover:text-white">
            Skip to the cards
          </Link>
        </div>
      </div>

      {/* Shown right after the start */}
      <div className="race-hint invisible absolute bottom-40 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-2xl bg-[#141317]/90 px-6 py-3 text-center md:bottom-44">
        <p className="font-mono text-sm uppercase tracking-[0.35em]" style={{ color: ACCENT }}>
          {touch ? "Swipe up to run" : "Scroll to run"}
        </p>
        {!touch && (
          <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.25em] text-white/55">
            or hold <kbd className="rounded border border-white/30 px-1.5 py-0.5">Space</kbd> / <kbd className="rounded border border-white/30 px-1.5 py-0.5">↑</kbd>
          </p>
        )}
      </div>
    </div>
  );
};

export default Intro;
