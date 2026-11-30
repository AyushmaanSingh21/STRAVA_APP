import { useEffect, useRef, useState, type RefObject } from "react";
import type { HeroScene } from "./scene";

/** How long we wait for the 3D before showing the still image instead. */
const STILL_AFTER_MS = 2500;

const canAnimate = () => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return false;
  const gl = document.createElement("canvas").getContext("webgl2");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return !!gl;
};

/**
 * Loads the hero's 3D after first paint and runs it only while the hero is on
 * screen and the tab is visible. Reports what the hero should show:
 *   dark  – headline on the dark page, 3D still on its way
 *   still – the still image (reduced motion, no WebGL, data saver, slow load)
 *   live  – the 3D is drawing
 */
export const useHeroScene = (section: RefObject<HTMLElement>, canvas: RefObject<HTMLCanvasElement>) => {
  const scene = useRef<HeroScene | null>(null);
  const [mode, setMode] = useState<"dark" | "still" | "live">("dark");

  useEffect(() => {
    const root = section.current;
    const cv = canvas.current;
    if (!root || !cv) return;
    if (!canAnimate()) {
      setMode("still");
      return;
    }

    let alive = true;
    let stillShown = false;
    let onScreen = true;
    const cleanups: (() => void)[] = [];
    const stillTimer = window.setTimeout(() => {
      stillShown = true;
      setMode((m) => (m === "dark" ? "still" : m));
    }, STILL_AFTER_MS);

    const boot = async () => {
      try {
        const { createHeroScene } = await import("./scene");
        if (!alive) return;
        let failed = false;
        const s: HeroScene = createHeroScene({
          canvas: cv,
          lit: stillShown, // the still is already lit: don't go dark again
          compact: window.innerWidth < 768,
          onFirstFrame: () => {
            window.clearTimeout(stillTimer);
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

        const run = () => (!failed && onScreen && !document.hidden ? s.start() : s.stop());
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
        window.clearTimeout(stillTimer);
        if (alive) setMode("still");
      }
    };

    // Let the headline paint before three.js competes for the main thread.
    const first = requestAnimationFrame(() => requestAnimationFrame(boot));

    return () => {
      alive = false;
      cancelAnimationFrame(first);
      window.clearTimeout(stillTimer);
      cleanups.forEach((fn) => fn());
      scene.current = null;
    };
  }, [section, canvas]);

  return { mode, scene };
};
