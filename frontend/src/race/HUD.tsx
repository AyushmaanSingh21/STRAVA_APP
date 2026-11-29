import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Map as MapIcon, X } from "lucide-react";
import { curve } from "./course";
import { race } from "./progress";
import { chapterIndexAt, type Chapter } from "./chapters";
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
    const sx = (w - pad * 2) / Math.max(1, maxX - minX);
    const sz = (h - pad * 2) / Math.max(1, maxZ - minZ);
    const s = Math.min(sx, sz);
    const map = (x: number, z: number) => [pad + (x - minX) * s + ((w - pad * 2) - (maxX - minX) * s) / 2, h - pad - (z - minZ) * s];
    const d = pts.map((p, i) => `${i ? "L" : "M"}${map(p.x, p.z).map((v) => v.toFixed(1)).join(",")}`).join(" ");
    const at = (u: number) => {
      const p = curve.getPointAt(Math.min(Math.max(u, 0), 1));
      return map(p.x, p.z);
    };
    return { d, at };
  }, [w, h, pad]);

/** Scroll the page so the runner lands just before a stage. */
export const jumpTo = (u: number) => {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  window.scrollTo({ top: Math.max(0, (u - 0.03) * max), behavior: "smooth" });
};

type Props = { chapters: Chapter[]; totalKm: number; totalMinutes: number; name: string };

const HUD = ({ chapters, totalKm, totalMinutes, name }: Props) => {
  const kmRef = useRef<HTMLSpanElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const paceRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const [stage, setStage] = useState(0);
  const [mapOpen, setMapOpen] = useState(false);
  const mini = useCoursePath(44, 64);
  const big = useCoursePath(260, 380, 14);
  const avgPace = totalKm > 0 ? totalMinutes / totalKm : 0;

  // 60fps DOM updates straight from the race state — no React re-render per frame.
  useEffect(() => {
    let raf = 0;
    let lastStage = -1;
    const tick = () => {
      const u = race.current;
      if (kmRef.current) kmRef.current.textContent = (u * totalKm).toFixed(3).padStart(totalKm >= 100 ? 7 : 6, "0");
      if (clockRef.current) clockRef.current.textContent = fmtClock(u * totalMinutes);
      if (paceRef.current) paceRef.current.textContent = Math.abs(race.velocity) > 0.0004 ? fmtPace(avgPace) : "--:--";
      if (barRef.current) barRef.current.style.transform = `scaleX(${u})`;
      if (dotRef.current) {
        const [x, y] = mini.at(u);
        dotRef.current.setAttribute("cx", String(x));
        dotRef.current.setAttribute("cy", String(y));
      }
      const idx = chapterIndexAt(chapters, u);
      if (idx !== lastStage) { lastStage = idx; setStage(idx); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [chapters, totalKm, totalMinutes, avgPace, mini]);

  const current = chapters[stage];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {/* Top bar */}
      <header className="pointer-events-auto flex items-center justify-between px-5 pt-5 md:px-8">
        <Link to="/wrap" className="font-grotesk text-xl uppercase tracking-tight text-white md:text-2xl">
          {name}<span style={{ color: ACCENT }}>.</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link
            to="/wrap"
            className="hidden rounded-full border border-white/15 bg-black/40 px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.25em] text-white/75 backdrop-blur transition-colors hover:text-white sm:inline-flex"
          >
            Card view
          </Link>
          <button
            onClick={() => setMapOpen(true)}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/40 px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.25em] text-white backdrop-blur transition-colors hover:border-[#FFB84D]"
          >
            <MapIcon className="h-3.5 w-3.5" style={{ color: ACCENT }} /> Course map
          </button>
        </div>
      </header>
      <div className="mx-5 mt-4 h-px bg-white/10 md:mx-8">
        <div ref={barRef} className="h-px origin-left" style={{ background: ACCENT, transform: "scaleX(0)" }} />
      </div>

      {/* Race panel */}
      <div className="absolute bottom-4 left-1/2 flex w-[min(92vw,420px)] -translate-x-1/2 items-center gap-4 rounded-[22px] border border-white/10 bg-[#0E0D13]/80 px-5 py-3.5 backdrop-blur-md md:bottom-7 md:w-auto md:gap-5 md:px-8 md:py-4">
        <svg width="44" height="64" viewBox="0 0 44 64" className="shrink-0">
          <path d={mini.d} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="2" strokeLinecap="round" />
          <circle ref={dotRef} r="3.5" fill={ACCENT} />
        </svg>
        <div className="font-mono">
          <p className="truncate whitespace-nowrap text-[10px] uppercase tracking-[0.22em] text-white/55 md:text-[11px] md:tracking-[0.25em]">
            Stage <span className="text-white">{String(stage + 1).padStart(2, "0")}</span>/{String(chapters.length).padStart(2, "0")}
            <span className="ml-3" style={{ color: ACCENT }}>{current?.gantry}</span>
          </p>
          <p className="mt-1 whitespace-nowrap text-3xl font-bold tabular-nums leading-none text-white md:text-5xl">
            <span ref={kmRef}>000.000</span>
            <span className="ml-2 text-sm font-normal" style={{ color: ACCENT }}>KM</span>
          </p>
          <p className="mt-2 whitespace-nowrap text-[10px] uppercase tracking-[0.18em] text-white/55 md:text-[11px] md:tracking-[0.2em]">
            Pace <span ref={paceRef} className="tabular-nums text-white">--:--</span>
            <span className="ml-5">Time </span><span ref={clockRef} className="tabular-nums text-white">0:00:00</span>
          </p>
        </div>
      </div>

      {/* Phones: the roadside billboards sit at the edge of a narrow frame, so
          the current stage's stat also rides along as a card up top. */}
      {current && (
        <div key={current.id} className="absolute inset-x-4 top-[88px] rounded-2xl border border-white/10 bg-[#0E0D13]/85 px-5 py-4 backdrop-blur-md md:hidden" style={{ animation: "rw-card .45s cubic-bezier(.16,1,.3,1) both" }}>
          <style>{"@keyframes rw-card{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}"}</style>
          <p className="font-mono text-[10px] uppercase tracking-[0.3em]" style={{ color: ACCENT }}>{current.kicker}</p>
          <p className="mt-1.5 truncate font-grotesk text-2xl uppercase leading-none tracking-tight text-white">{current.title}</p>
          <p className="mt-2 font-grotesk text-5xl leading-none tracking-tight text-white">
            {current.big}
            {current.unit && <span className="ml-2 font-mono text-xs uppercase tracking-[0.15em] text-white/55">{current.unit}</span>}
          </p>
          <p className="mt-2 line-clamp-2 font-mono text-[11px] leading-snug text-white/60">{current.note}</p>
        </div>
      )}

      {/* Course map panel */}
      {mapOpen && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/60 p-5 backdrop-blur-sm" onClick={() => setMapOpen(false)}>
          <div
            className="flex w-full max-w-2xl flex-col gap-6 rounded-[26px] border border-white/10 bg-[#0E0D13] p-6 md:flex-row md:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <svg width="260" height="380" viewBox="0 0 260 380" className="mx-auto hidden shrink-0 md:block">
              <path d={big.d} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="6" strokeLinecap="round" />
              {chapters.map((c, i) => {
                const [x, y] = big.at(c.u);
                return (
                  <g key={c.id}>
                    <circle cx={x} cy={y} r={i === stage ? 7 : 5} fill={i <= stage ? ACCENT : "#2A2935"} stroke="#0E0D13" strokeWidth="2" />
                  </g>
                );
              })}
            </svg>
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[11px] uppercase tracking-[0.3em]" style={{ color: ACCENT }}>Course map</p>
                <button onClick={() => setMapOpen(false)} aria-label="Close course map" className="text-white/60 hover:text-white">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-1">
                {chapters.map((c, i) => (
                  <li key={c.id}>
                    <button
                      onClick={() => { setMapOpen(false); jumpTo(c.u); }}
                      className={`flex w-full items-baseline gap-4 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/[0.06] ${i === stage ? "bg-white/[0.06]" : ""}`}
                    >
                      <span className="font-mono text-xs text-white/40">{String(i + 1).padStart(2, "0")}</span>
                      <span className="font-grotesk text-xl uppercase tracking-tight text-white">{c.gantry}</span>
                      <span className="ml-auto font-mono text-xs text-white/40">{(c.u * totalKm).toFixed(0)} km</span>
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
