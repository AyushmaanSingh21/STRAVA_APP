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
 * A live "runners wrapped" pill for the hero: pulsing dot and a count that
 * runs up. Renders nothing until the number
 * arrives, so a sleeping or unreachable backend never shows a zero.
 */
const RunnerCount = ({ className = "" }: { className?: string }) => {
  const count = useRunnerCount();
  const n = useCountUp(count);
  if (count == null) return null;

  return (
    <div
      className={`inline-flex items-center gap-3 rounded-full border border-white/10 bg-black/40 py-2 pl-3 pr-4 backdrop-blur-md ${className}`}
      style={{ animation: "rc-in .6s cubic-bezier(.16,1,.3,1) both" }}
      aria-live="polite"
    >
      <style>{`@keyframes rc-in{from{opacity:0;transform:translateY(8px)}}
@keyframes rc-ping{0%{transform:scale(1);opacity:.7}80%,100%{transform:scale(2.6);opacity:0}}
@media (prefers-reduced-motion: reduce){.rc-ping{animation:none!important}}`}</style>
      <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden>
        <span className="rc-ping absolute inset-0 rounded-full bg-[#2FB67C]" style={{ animation: "rc-ping 1.8s cubic-bezier(0,0,.2,1) infinite" }} />
        <span className="relative h-2.5 w-2.5 rounded-full bg-[#2FB67C]" />
      </span>
      <span className="font-grotesk text-xl leading-none tabular-nums text-white">{n.toLocaleString()}</span>
      <span className="font-mono text-[10.5px] uppercase leading-tight tracking-[0.22em] text-white/60">
        runners
        <br className="sm:hidden" /> <span className="text-[#FFB84D]">wrapped</span> so far
      </span>
    </div>
  );
};

export default RunnerCount;
