import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { X } from "lucide-react";
import { openTipJar } from "./TipJar";
import { LINKS } from "@/config/links";

const HINT_KEY = "rw_tip_hint";

/** The races are full-screen experiences: no jar there (the finish has its own line). */
const hidden = (path: string) => /^\/(wrap\/race|recap\/race|callback)/.test(path);

/**
 * A small bright tip jar that floats in the bottom-right corner. A coin drops
 * in now and then; the first visit gets one tiny "psst" bubble, never again.
 */
const FloatingTipJar = () => {
  const { pathname } = useLocation();
  const [hint, setHint] = useState(false);

  useEffect(() => {
    if (hidden(pathname)) return;
    try {
      if (localStorage.getItem(HINT_KEY)) return;
    } catch {
      return;
    }
    const show = setTimeout(() => setHint(true), 9000);
    return () => clearTimeout(show);
  }, [pathname]);

  useEffect(() => {
    if (!hint) return;
    try { localStorage.setItem(HINT_KEY, "1"); } catch { /* ignore */ }
    const hide = setTimeout(() => setHint(false), 7000);
    return () => clearTimeout(hide);
  }, [hint]);

  if (hidden(pathname)) return null;

  // The card board keeps its zoom controls in that corner: sit above them.
  const lift = pathname === "/wrap" ? "bottom-[76px] md:bottom-[92px]" : "bottom-4 md:bottom-6";

  return (
    <div className={`fixed right-4 z-[60] flex flex-col items-end gap-3 md:right-6 ${lift}`}>
      <style>{`
        @keyframes tj-wobble{0%,82%,100%{transform:rotate(0)}85%{transform:rotate(-9deg)}89%{transform:rotate(7deg)}93%{transform:rotate(-4deg)}97%{transform:rotate(2deg)}}
        @keyframes tj-coin{0%,55%{transform:translateY(-16px);opacity:0}62%{opacity:1}80%{transform:translateY(13px);opacity:1}86%,100%{transform:translateY(13px);opacity:0}}
        @keyframes tj-glow{0%,100%{filter:drop-shadow(0 6px 14px rgba(255,184,77,.55))}50%{filter:drop-shadow(0 6px 22px rgba(255,184,77,.95))}}
        @keyframes tj-bubble{from{opacity:0;transform:translateY(6px) scale(.9)}}
        @media (prefers-reduced-motion: reduce){.tj-m{animation:none!important}}
      `}</style>

      {LINKS.productHunt && (
        <a
          href={LINKS.productHunt}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 rounded-full border border-white/15 bg-[#141317]/90 py-2 pl-2.5 pr-4 text-[13px] font-medium text-white/85 backdrop-blur transition hover:-translate-y-0.5 hover:border-[#DA552F]/70 hover:text-white"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#DA552F] font-grotesk text-sm leading-none text-white">P</span>
          Upvote on Product Hunt
        </a>
      )}

      <div className="relative">
      {hint && (
        <div
          className="tj-m absolute bottom-[calc(100%+10px)] right-0 flex w-max max-w-[220px] items-center gap-2 rounded-2xl rounded-br-md bg-white px-3.5 py-2.5 font-mono text-[11px] leading-snug text-[#0B0910] shadow-[0_10px_30px_-10px_rgba(0,0,0,.6)]"
          style={{ animation: "tj-bubble .35s cubic-bezier(.16,1,.3,1) both" }}
        >
          <span>psst… liked it? the tip jar's right here 🫶</span>
          <button onClick={() => setHint(false)} aria-label="Dismiss" className="shrink-0 text-black/40 hover:text-black">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <button
        onClick={() => { setHint(false); openTipJar(); }}
        aria-label="Support the builder: open the tip jar"
        className="group relative flex flex-col items-center"
      >
        <span
          className="tj-m relative flex h-16 w-16 items-center justify-center transition-transform duration-200 group-hover:-translate-y-1 group-hover:scale-110 group-active:scale-95 md:h-[72px] md:w-[72px]"
          style={{ animation: "tj-glow 2.8s ease-in-out infinite" }}
        >
          <svg viewBox="0 0 48 48" className="tj-m h-full w-full" style={{ animation: "tj-wobble 6s ease-in-out infinite", transformOrigin: "50% 90%" }} aria-hidden>
            {/* falling coin */}
            <g className="tj-m" style={{ animation: "tj-coin 6s ease-in infinite" }}>
              <circle cx="24" cy="6" r="4" fill="#FFF3C4" stroke="#0B0910" strokeWidth="2" />
            </g>
            {/* lid */}
            <rect x="14" y="9" width="20" height="6" rx="2.5" fill="#FFB84D" stroke="#0B0910" strokeWidth="1.5" />
            {/* glass */}
            <rect x="11" y="14" width="26" height="29" rx="9" fill="#FFFFFF" fillOpacity="0.9" stroke="#0B0910" strokeWidth="2.5" />
            {/* coins inside */}
            <circle cx="18.5" cy="36.5" r="4" fill="#FFB84D" stroke="#0B0910" strokeWidth="1.8" />
            <circle cx="28" cy="37" r="4" fill="#FFB84D" stroke="#0B0910" strokeWidth="1.8" />
            <circle cx="23.5" cy="31" r="4" fill="#FFD36E" stroke="#0B0910" strokeWidth="1.8" />
            {/* heart label */}
            <path d="M24 26.2c-3.6-2.4-5.4-4.2-5.4-6.2 0-1.5 1.2-2.6 2.6-2.6 1.1 0 2.1.6 2.8 1.6.7-1 1.7-1.6 2.8-1.6 1.4 0 2.6 1.1 2.6 2.6 0 2-1.8 3.8-5.4 6.2z" fill="#E4572E" />
            {/* glass shine */}
            <path d="M15.5 20v12" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.9" />
          </svg>
        </span>
        <span className="-mt-0.5 whitespace-nowrap rounded-full bg-[#141317]/90 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[#FFB84D] ring-1 ring-white/10 backdrop-blur transition-colors group-hover:text-white">
          support the builder
        </span>
      </button>
      </div>
    </div>
  );
};

export default FloatingTipJar;
