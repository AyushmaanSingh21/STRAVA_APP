import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import { gsap, useGSAP } from "@/lib/gsap";
import { initiateStravaLogin } from "@/services/stravaAuth";
import { useHeroScene } from "@/hero/useHeroScene";

const Hero = () => {
  const container = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { mode } = useHeroScene(container, canvas);
  const navigate = useNavigate();
  // Returning athletes go straight to their dashboard instead of re-connecting.
  const signedIn = typeof window !== "undefined" && !!localStorage.getItem("strava_auth");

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
    <section ref={container} className="relative z-0 h-[100svh] min-h-[600px] w-full overflow-hidden bg-[#05040b]">
      <canvas
        ref={canvas}
        aria-hidden
        className={`absolute inset-0 h-full w-full transition-opacity duration-700 ${mode === "live" ? "opacity-100" : "opacity-0"}`}
      />

      {/* Legibility: shade the headline side, and settle into the page below */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(5,4,11,0.75),rgba(5,4,11,0.35)_45%,transparent_60%)] md:bg-[linear-gradient(to_right,rgba(5,4,11,0.8),rgba(5,4,11,0.35)_38%,transparent_58%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-b from-transparent to-[#0B0910]" />

      <div className="relative z-10 flex h-full flex-col items-start justify-start px-6 pt-[17svh] md:justify-center md:px-10 md:pt-16">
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

        <button
          onClick={() => (signedIn ? navigate("/dashboard") : initiateStravaLogin())}
          className="nb-cue mt-5 rounded-full bg-[#FC4C02] px-8 py-4 font-grotesk text-lg uppercase tracking-widest text-white transition-transform duration-150 active:scale-[0.97] md:mt-7"
        >
          {signedIn ? "Open dashboard" : "Connect Strava"}
        </button>
      </div>
    </section>
  );
};

export default Hero;
