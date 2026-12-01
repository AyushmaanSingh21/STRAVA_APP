import { useEffect, useRef, useState, type RefObject } from "react";
import type { HeroScene } from "./scene";

const canAnimate = () => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return false;
  const gl = document.createElement("canvas").getContext("webgl2");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return !!gl;
};

/** Run the live scene while the hero and tab are visible. The poster covers startup and fallbacks. */
export const useHeroScene = (section: RefObject<HTMLElement>, canvas: RefObject<HTMLCanvasElement>, paused = false) => {
  const scene = useRef<HeroScene | null>(null);
  const [mode, setMode] = useState<"still" | "live">("still");

  const pausedRef = useRef(paused);
  const syncPlayback = useRef<(() => void) | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
    syncPlayback.current?.();
  }, [paused]);

  useEffect(() => {
    const root = section.current;
    const cv = canvas.current;
    if (!root || !cv || !canAnimate()) return;

    let alive = true;
    let onScreen = true;
    const cleanups: (() => void)[] = [];

    const boot = async () => {
      try {
        const { createHeroScene } = await import("./scene");
        if (!alive) return;
        let failed = false;
        const s: HeroScene = createHeroScene({
          canvas: cv,
          lit: true,
          compact: window.innerWidth < 768,
          onFirstFrame: () => {
            if (alive) setMode("live");
          },
          onTooSlow: () => {
            failed = true;
            s.stop();
            if (alive) setMode("still");
          },
        });
        scene.current = s;

        const fit = () => s.resize(root.clientWidth, root.clientHeight);
        fit();
        const ro = new ResizeObserver(fit);
        ro.observe(root);

        const run = () => (!failed && !pausedRef.current && onScreen && !document.hidden ? s.start() : s.stop());
        syncPlayback.current = run;
        const io = new IntersectionObserver(([e]) => {
          onScreen = e.isIntersecting;
          run();
        });
        io.observe(root);
        document.addEventListener("visibilitychange", run);

        const onScroll = () => s.setScroll(Math.min(1, Math.max(0, window.scrollY / root.clientHeight)));
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });

        const onPointer = (e: PointerEvent) => {
          if (e.pointerType !== "mouse") return;
          s.setPointer((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
        };
        window.addEventListener("pointermove", onPointer, { passive: true });

        const onLost = (e: Event) => {
          e.preventDefault();
          failed = true;
          s.stop();
          setMode("still");
        };
        cv.addEventListener("webglcontextlost", onLost);

        cleanups.push(() => {
          ro.disconnect();
          io.disconnect();
          document.removeEventListener("visibilitychange", run);
          window.removeEventListener("scroll", onScroll);
          window.removeEventListener("pointermove", onPointer);
          cv.removeEventListener("webglcontextlost", onLost);
          s.dispose();
        });
        run();
      } catch (err) {
        console.warn("Hero scene unavailable, showing the still image", err);
        if (alive) setMode("still");
      }
    };

    // Let the headline paint before three.js competes for the main thread.
    const first = requestAnimationFrame(() => requestAnimationFrame(boot));

    return () => {
      alive = false;
      cancelAnimationFrame(first);
      cleanups.forEach((fn) => fn());
      syncPlayback.current = null;
      scene.current = null;
    };
  }, [section, canvas]);

  return { mode, scene };
};
