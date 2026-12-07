import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import SampleWrap from "./SampleWrap";
import { useNavigate } from "react-router-dom";
import { gsap, useGSAP } from "@/lib/gsap";
import { initiateStravaLogin } from "@/services/stravaAuth";
import { useHeroScene } from "@/hero/useHeroScene";

const Hero = () => {
  const container = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stadium = useRef<HTMLDivElement>(null);
  const poster = useRef<HTMLImageElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const { mode, scene } = useHeroScene(stadium, canvas, previewOpen);

  const closePreview = () => {
    setPreviewOpen(false);
    previewButton.current?.focus();
  };

  useEffect(() => {
    if (!previewOpen) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePreview();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [previewOpen]);
  const navigate = useNavigate();
  // Returning athletes go straight to their dashboard instead of re-connecting.
  const signedIn = typeof window !== "undefined" && !!localStorage.getItem("strava_auth");

  const [call, setCall] = useState<"Set" | "Go" | null>(null);

  // Returning athletes and anyone without the 3D go straight through. New
  // ones get a starter's call: Set, Go, sprint, then Strava (under a second).
  const begin = async () => {
    if (call) return;
    setPreviewOpen(false);
    if (signedIn) return navigate("/dashboard");
    const live = mode === "live" ? scene.current : null;
    if (live) {
      setCall("Set");
      await new Promise((r) => setTimeout(r, 180));
      setCall("Go");
      // The timeout covers a paused tab: never hold the login hostage.
      await Promise.race([live.launch(), new Promise((r) => setTimeout(r, 600))]);
    }
    initiateStravaLogin();
  };

  // Back from Strava via the browser's page cache: put the runner back.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setCall(null);
      scene.current?.reset();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [scene]);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap
          .timeline({ defaults: { ease: "power4.out" } })
          .from(".nb-line-inner", { yPercent: 110, stagger: 0.1, duration: 0.9 })
          .from(".nb-cue", { autoAlpha: 0, y: 10, duration: 0.5 }, "-=0.45");
      });
      return () => mm.revert();
    },
    { scope: container }
  );

  return (
    <section ref={container} className="relative z-0 min-h-[max(600px,100svh)] w-full overflow-hidden bg-[#05040b]">
      <div ref={stadium} className="absolute inset-x-0 top-0 h-[max(600px,100svh)]">
        <picture>
          <source media="(max-aspect-ratio: 17/20)" srcSet="/hero/track-portrait.webp" />
          <img
            ref={poster}
            src="/hero/track.webp"
            fetchPriority="high"
            alt="A runner made of light on a floodlit track, trailing a glowing GPS route"
            className="absolute inset-0 h-full w-full object-cover"
          />
        </picture>
        <canvas
          ref={canvas}
          aria-hidden
          className={`absolute inset-0 h-full w-full transition-opacity duration-700 ${mode === "live" ? "opacity-100" : "opacity-0"}`}
        />
      </div>

      {/* Legibility: shade the headline side, and settle into the page below */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(5,4,11,0.75),rgba(5,4,11,0.35)_45%,transparent_60%)] md:bg-[linear-gradient(to_right,rgba(5,4,11,0.8),rgba(5,4,11,0.35)_38%,transparent_58%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-b from-transparent to-[#0B0910]" />

      <div aria-hidden className={`pointer-events-none absolute inset-0 bg-[#09080e] transition-opacity duration-300 ${previewOpen ? "opacity-80" : "opacity-0"}`} />
      <div className="relative z-10 grid min-h-[max(600px,100svh)] content-start gap-7 px-6 pb-8 pt-[max(6rem,13svh)] md:grid-cols-[1.1fr_1fr] md:content-center md:items-center md:px-10 md:pt-20">
        <div>
          <h1 className="text-left font-grotesk uppercase leading-[0.95] tracking-tight text-white">
            <span className="block overflow-hidden pb-1">
              <span className="nb-line-inner block text-[clamp(2.75rem,5.8vw,5.4rem)]">
                Your Strava<span className="text-[#FFB84D]">.</span>
              </span>
            </span>
            <span className="block overflow-hidden pb-1">
              <span className="nb-line-inner block text-[clamp(2.75rem,5.8vw,5.4rem)]">
                Your story<span className="text-[#FFB84D]">.</span>
              </span>
            </span>
            <span className="-ml-3 block overflow-hidden pb-3 pl-3 pr-6">
              <span className="nb-line-inner block font-condiment normal-case leading-none tracking-normal text-[#FFB84D] text-[clamp(3.4rem,7.2vw,6.4rem)]">
                Wrapped<span className="text-white">.</span>
              </span>
            </span>
          </h1>

          <div className="nb-cue mt-5 flex flex-col items-start gap-x-5 md:mt-7 md:flex-row md:flex-wrap md:items-center">
            <button
              onClick={begin}
              aria-label={signedIn ? "Open dashboard" : "Connect Strava"}
              className="min-w-[13.5rem] rounded-full bg-[#FC4C02] px-8 py-4 font-grotesk text-lg uppercase tracking-widest text-white transition-transform duration-150 active:scale-[0.97]"
            >
              {call ?? (signedIn ? "Open dashboard" : "Connect Strava")}
            </button>
            <button
              type="button"
              ref={previewButton}
              aria-expanded={previewOpen}
              aria-controls="sample-wrap"
              disabled={!!call}
              onClick={() => setPreviewOpen(!previewOpen)}
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[#fff3da] underline decoration-[#ffb84d]/65 underline-offset-4 hover:text-[#ffb84d]"
            >
              {previewOpen ? "Hide sample wrap" : "See a sample wrap"}
              <ArrowUpRight size={16} aria-hidden />
            </button>
          </div>
          <p className="nb-cue mt-4 max-w-sm text-xs leading-relaxed text-white/60">
            Runs only. We read your runs and nothing else, and never save them.
          </p>
        </div>
        <div id="sample-wrap" hidden={!previewOpen}>
          {previewOpen && <SampleWrap scene={mode === "live" ? scene.current : null} poster={poster} onClose={closePreview} />}
        </div>
      </div>
    </section>
  );
};

export default Hero;
