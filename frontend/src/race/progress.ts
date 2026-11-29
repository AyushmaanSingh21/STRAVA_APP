import { useEffect } from "react";

/**
 * Shared, render-loop-friendly race progress. Plain mutable object (not React
 * state) so the 60fps camera and HUD can read it without re-rendering React.
 *   target  – where scroll says we are (0..1)
 *   current – eased value the camera actually uses (chases target)
 */
export const race = { target: 0, current: 0, velocity: 0 };

/** Map page scroll to race.target and let Space / ↑ / ↓ "run" too. */
export const useScrollProgress = (enabled: boolean) => {
  useEffect(() => {
    if (!enabled) return;
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      race.target = max > 0 ? window.scrollY / max : 0;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    // Holding Space / ArrowUp keeps running forward; ArrowDown backs up.
    let dir = 0;
    let raf = 0;
    const step = () => {
      if (dir !== 0) window.scrollBy(0, dir * 14);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "ArrowUp") { dir = 1; e.preventDefault(); }
      if (e.code === "ArrowDown") { dir = -1; e.preventDefault(); }
    };
    const up = (e: KeyboardEvent) => {
      if (["Space", "ArrowUp", "ArrowDown"].includes(e.code)) dir = 0;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      cancelAnimationFrame(raf);
    };
  }, [enabled]);
};
