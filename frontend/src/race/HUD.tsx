import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LayoutGrid, Map as MapIcon, X } from "lucide-react";
import { curve } from "./course";
import { race } from "./progress";
import { stopProgress } from "./timeline";
import type { Chapter } from "./chapters";
import { fmtPace } from "@/components/wrapCards";

const ACCENT = "#FFB84D";

const fmtClock = (minutes: number) => {
  const total = Math.max(0, Math.round(minutes * 60));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

/** Top-down outline of the course as an SVG path, normalised into a box. */
const useCoursePath = (w: number, h: number, pad = 6) =>
  useMemo(() => {
    const pts = curve.getSpacedPoints(160);
    const xs = pts.map((p) => p.x);
    const zs = pts.map((p) => p.z);
    const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const s = Math.min((w - pad * 2) / Math.max(1, maxX - minX), (h - pad * 2) / Math.max(1, maxZ - minZ));
    const map = (x: number, z: number) => [pad + (x - minX) * s + ((w - pad * 2) - (maxX - minX) * s) / 2, h - pad - (z - minZ) * s];
    const d = pts.map((p, i) => `${i ? "L" : "M"}${map(p.x, p.z).map((v) => v.toFixed(1)).join(",")}`).join(" ");
    const at = (u: number) => {
      const p = curve.getPointAt(Math.min(Math.max(u, 0), 1));
      return map(p.x, p.z);
    };
    return { d, at };
  }, [w, h, pad]);

/** Scroll to a chapter's pit stop (card fully presented). */
export const jumpToStop = (index: number) => {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  window.scrollTo({ top: stopProgress(index) * max, behavior: "smooth" });
};

type Props = { chapters: Chapter[]; totalKm: number; totalMinutes: number; handle: string; label: string };

const iconBtn =
  "flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#141317]/80 text-white/70 transition-colors hover:border-[#FFB84D] hover:text-[#FFB84D]";

const HUD = ({ chapters, totalKm, totalMinutes, handle, label }: Props) => {
  const kmRef = useRef<HTMLSpanElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const paceRef = useRef<HTMLSpanElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const [stage, setStage] = useState(0);
  const [mapOpen, setMapOpen] = useState(false);
  const mini = useCoursePath(40, 58);
  const big = useCoursePath(240, 360, 14);
  const avgPace = totalKm > 0 ? totalMinutes / totalKm : 0;

  // Per-frame DOM writes from the shared race state (no React re-render per frame).
  useEffect(() => {
    let raf = 0;
    let last = -1;
    const tick = () => {
      const frac = race.u / 0.985; // END_U → the full season total at the finish
      if (kmRef.current) kmRef.current.textContent = (frac * totalKm).toFixed(1);
      if (clockRef.current) clockRef.current.textContent = fmtClock(frac * totalMinutes);
      if (paceRef.current) paceRef.current.textContent = race.speed > 0.002 ? fmtPace(avgPace) : "--:--";
      if (dotRef.current) {
        const [x, y] = mini.at(race.u);
        dotRef.current.setAttribute("cx", String(x));
        dotRef.current.setAttribute("cy", String(y));
      }
      if (race.lastStop !== last) { last = race.lastStop; setStage(last); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [totalKm, totalMinutes, avgPace, mini]);

  const current = chapters[stage];

  return (
    <div className="pointer-events-none fixed inset-0 z-30 select-none">
      {/* Top bar — same language as the Wrap page header */}
      <header className="pointer-events-auto flex items-center justify-between px-5 py-4 font-mono text-[11px] uppercase tracking-[0.3em] md:px-10">
        <div className="flex min-w-0 items-center gap-4">
          <span className="truncate text-white/70">{handle}</span>
          <span className="hidden shrink-0 sm:inline" style={{ color: ACCENT }}>/ {label} race</span>
        </div>
        <div className="flex items-center gap-4">
          <nav className="hidden items-center gap-2 md:flex" aria-label="Pit stops">
            {chapters.map((c, i) => (
              <button
                key={c.id}
                onClick={() => jumpToStop(i)}
                aria-label={`Go to ${c.gantry}`}
                className={`h-1 rounded-full transition-[width,background-color] duration-300 ${i === stage ? "w-7" : "w-1 bg-white/20 hover:bg-white/50"}`}
                style={i === stage ? { background: ACCENT } : undefined}
              />
            ))}
          </nav>
          <button onClick={() => setMapOpen(true)} aria-label="Course map" className={iconBtn}>
            <MapIcon className="h-4 w-4" />
          </button>
          <Link to="/wrap" aria-label="Card view" className={iconBtn}>
            <LayoutGrid className="h-4 w-4" />
          </Link>
        </div>
      </header>

      {/* Race panel */}
      <div className="absolute bottom-4 left-1/2 flex w-[min(92vw,400px)] -translate-x-1/2 items-center gap-4 rounded-[24px] border border-white/[0.07] bg-[#141317]/95 px-5 py-4 md:bottom-6 md:w-auto md:min-w-[410px] md:gap-5 md:px-7">
        <svg width="40" height="58" viewBox="0 0 40 58" className="shrink-0">
          <path d={mini.d} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="2" strokeLinecap="round" />
          <circle ref={dotRef} r="3.5" fill={ACCENT} />
        </svg>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.3em] text-white/45">
              Stage {String(stage + 1).padStart(2, "0")} / {String(chapters.length).padStart(2, "0")}
            </p>
            <p className="shrink-0 whitespace-nowrap font-condiment text-lg leading-none md:text-xl" style={{ color: ACCENT }}>
              {current?.gantry.toLowerCase()}
            </p>
          </div>
          <p className="mt-1.5 whitespace-nowrap font-grotesk text-5xl leading-none tracking-tight text-white">
            <span ref={kmRef} className="tabular-nums">0.0</span>
            <span className="ml-2 font-condiment text-2xl tracking-normal" style={{ color: ACCENT }}>km</span>
          </p>
          <p className="mt-2 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.25em] text-white/45">
            Pace <span ref={paceRef} className="tabular-nums text-white/85">--:--</span>
            <span className="ml-4">Time </span><span ref={clockRef} className="tabular-nums text-white/85">0:00:00</span>
          </p>
        </div>
      </div>

      {/* Course map */}
      {mapOpen && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-5" onClick={() => setMapOpen(false)}>
          <div
            className="flex w-full max-w-2xl flex-col gap-6 rounded-[24px] border border-white/[0.07] bg-[#141317] p-6 md:flex-row md:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <svg width="240" height="360" viewBox="0 0 240 360" className="mx-auto hidden shrink-0 md:block">
              <path d={big.d} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="6" strokeLinecap="round" />
              {chapters.map((c, i) => {
                const [x, y] = big.at(c.u);
                return <circle key={c.id} cx={x} cy={y} r={i === stage ? 7 : 5} fill={i <= stage ? ACCENT : "#2A2935"} stroke="#141317" strokeWidth="2" />;
              })}
            </svg>
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[11px] uppercase tracking-[0.35em]" style={{ color: ACCENT }}>/ course map</p>
                <button onClick={() => setMapOpen(false)} aria-label="Close course map" className={iconBtn}>
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-1">
                {chapters.map((c, i) => (
                  <li key={c.id}>
                    <button
                      onClick={() => { setMapOpen(false); jumpToStop(i); }}
                      className={`flex w-full items-baseline gap-4 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/[0.05] ${i === stage ? "bg-white/[0.05]" : ""}`}
                    >
                      <span className="font-mono text-[11px] text-white/35">{String(i + 1).padStart(2, "0")}</span>
                      <span className="font-grotesk text-xl uppercase tracking-tight text-white">{c.gantry}</span>
                      <span className="ml-auto truncate font-condiment text-lg" style={{ color: ACCENT }}>{c.kicker.toLowerCase()}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HUD;
