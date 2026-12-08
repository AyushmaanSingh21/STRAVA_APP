import { useEffect, useState } from "react";

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

/** How many athletes have connected (GET /api/users/count, cached 60 s on the server). */
const useRunnerCount = () => {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    // The free Render dyno can take a while to wake; give up quietly after 20 s.
    const timer = setTimeout(() => ctrl.abort(), 20000);
    fetch(`${BACKEND_URL}/api/users/count`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => typeof d?.count === "number" && d.count > 0 && setCount(d.count))
      .catch(() => {})
      .finally(() => clearTimeout(timer));
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, []);
  return count;
};

/** Counts from 0 to `end` with an ease-out; jumps straight there for reduced motion. */
const useCountUp = (end: number | null, ms = 1400) => {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (end == null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setN(end);
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setN(Math.round(end * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [end, ms]);
  return n;
};

/**
 * Live "runners wrapped" stat for the hero: pulsing dot, a count that runs up
 * and a hand-drawn amber underline that scribbles in under it. Renders nothing
 * until the number arrives, so a sleeping or unreachable backend never shows a zero.
 */
const RunnerCount = ({ className = "" }: { className?: string }) => {
  const count = useRunnerCount();
  const n = useCountUp(count);
  if (count == null) return null;

  return (
    <div
      className={`inline-flex items-center gap-2.5 ${className}`}
      style={{ animation: "rc-in .6s cubic-bezier(.16,1,.3,1) both" }}
      aria-live="polite"
    >
      <style>{`@keyframes rc-in{from{opacity:0;transform:translateY(8px)}}
@keyframes rc-ping{0%{transform:scale(1);opacity:.7}80%,100%{transform:scale(2.6);opacity:0}}
@keyframes rc-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@media (prefers-reduced-motion: reduce){.rc-m{animation:none!important;stroke-dashoffset:0!important}}`}</style>
      <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden>
        <span className="rc-m absolute inset-0 rounded-full bg-[#2FB67C]" style={{ animation: "rc-ping 1.8s cubic-bezier(0,0,.2,1) infinite" }} />
        <span className="relative h-2.5 w-2.5 rounded-full bg-[#2FB67C]" />
      </span>
      <span className="relative">
        <span className="font-grotesk text-[28px] leading-none tabular-nums text-white">{n.toLocaleString()}</span>
        {/* scribbled marker underline */}
        <svg viewBox="0 0 120 14" preserveAspectRatio="none" className="absolute -bottom-2.5 -left-1 h-3 w-[calc(100%+8px)]" aria-hidden>
          <path
            className="rc-m"
            d="M3 8.5C22 5 44 4.2 66 5.2s34 1.6 50-.6M10 11.2c20-2.4 46-3 74-2.2"
            fill="none"
            stroke="#FFB84D"
            strokeWidth="3"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            style={{ strokeDashoffset: 1, animation: "rc-draw .9s .5s cubic-bezier(.65,0,.35,1) forwards" }}
          />
        </svg>
      </span>
      <span className="text-sm text-white/60">runners wrapped</span>
    </div>
  );
};

export default RunnerCount;
