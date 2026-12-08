import { useEffect, useState } from "react";
import { LINKS } from "@/config/links";

const CACHE_KEY = "rw_gh_stars";
/** GitHub caches this endpoint for 60 s, so asking more often gains nothing. */
const FRESH_MS = 60_000;
/** Poll while the tab is visible: 20 calls/hour, well inside GitHub's 60/hour per IP. */
const POLL_MS = 3 * 60_000;

/** 1234 → "1.2k" */
const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/.0$/, "")}k` : String(n));

type Cached = { n: number; t: number };
const readCache = (): Cached | null => {
  try {
    const v = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    return typeof v?.n === "number" && typeof v?.t === "number" ? v : null;
  } catch {
    return null;
  }
};

/**
 * Live star count from GitHub's public API. Shows the last known number at
 * once, then refreshes it: on load, whenever the tab comes back into view
 * (e.g. right after starring the repo on GitHub), and every few minutes.
 */
const useStars = () => {
  const [stars, setStars] = useState<number | null>(() => readCache()?.n ?? null);
  useEffect(() => {
    if (!LINKS.githubRepo) return;
    let ctrl: AbortController | null = null;
    const refresh = () => {
      if (document.hidden) return;
      const cached = readCache();
      if (cached && Date.now() - cached.t < FRESH_MS) return setStars(cached.n);
      ctrl?.abort();
      ctrl = new AbortController();
      fetch(`https://api.github.com/repos/${LINKS.githubRepo}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (typeof d?.stargazers_count !== "number") return;
          setStars(d.stargazers_count);
          try { localStorage.setItem(CACHE_KEY, JSON.stringify({ n: d.stargazers_count, t: Date.now() })); } catch { /* ignore */ }
        })
        .catch(() => {});
    };
    refresh();
    const poll = setInterval(refresh, POLL_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      ctrl?.abort();
      clearInterval(poll);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return stars;
};

export const GitHubMark = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
  </svg>
);

/** "Star on GitHub ★ 12" pill. The count appears once GitHub answers (public repos only). */
const GitHubStar = ({ className = "" }: { className?: string }) => {
  const stars = useStars();
  if (!LINKS.githubRepo) return null;
  return (
    <a
      href={`https://github.com/${LINKS.githubRepo}`}
      target="_blank"
      rel="noopener noreferrer"
      className={`group items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] py-1.5 pl-3 pr-1.5 text-sm text-white/85 transition hover:border-white/35 hover:text-white ${className}`}
    >
      <GitHubMark className="h-4 w-4" />
      <span className="font-medium">Star on GitHub</span>
      <span className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 font-mono text-xs text-white">
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-[#FFB84D] transition-transform duration-300 group-hover:rotate-[72deg] group-hover:scale-110" fill="currentColor" aria-hidden>
          <path d="M8 .25a.75.75 0 01.673.418l1.882 3.815 4.21.612a.75.75 0 01.416 1.279l-3.046 2.97.719 4.192a.75.75 0 01-1.088.791L8 12.347l-3.766 1.98a.75.75 0 01-1.088-.79l.72-4.194L.818 6.374a.75.75 0 01.416-1.28l4.21-.611L7.327.668A.75.75 0 018 .25z" />
        </svg>
        {stars != null && stars > 0 && short(stars)}
      </span>
    </a>
  );
};

export default GitHubStar;
