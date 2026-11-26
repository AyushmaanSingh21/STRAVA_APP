import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { gsap, useGSAP } from "@/lib/gsap";
import { initiateStravaLogin } from "@/services/stravaAuth";

const IMG = "/hero-bg.webp";

// Fractal-noise film grain (data URI, no network).
const NOISE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

const Hero = () => {
  const container = useRef<HTMLElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  // Everything stays CSS-hidden until the background has decoded, so a cold
  // reload never shows the headline alone on the flat fallback color — and a
  // broken image can't blank the hero either.
  const [imgReady, setImgReady] = useState(false);
  const navigate = useNavigate();
  // Returning athletes go straight to their dashboard instead of re-connecting.
  const signedIn = typeof window !== "undefined" && !!localStorage.getItem("strava_auth");

  // Cached images can decode before React attaches onLoad — catch that.
  useEffect(() => {
    if (container.current?.querySelector("img")?.complete) setImgReady(true);
  }, []);

  useGSAP(
    () => {
      if (!imgReady) return; // reveal runs once the bg is on screen

      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap
          .timeline({ defaults: { ease: "power4.out" } })
          .from(".nb-img", { autoAlpha: 0, scale: 1.1, duration: 2.4, ease: "power2.out" })
          .from(
            ".nb-line-inner",
            { yPercent: 120, autoAlpha: 0, stagger: 0.14, duration: 1.1 },
            0.35
          )
          .from(".nb-cue", { autoAlpha: 0, y: -8, duration: 0.6 }, "-=0.25");

        gsap.to(bgRef.current, {
          yPercent: 10,
          ease: "none",
          scrollTrigger: {
            trigger: container.current,
            start: "top top",
            end: "bottom top",
            scrub: true,
          },
        });

        gsap.to(".nb-cue-line", {
          scaleY: 0.35,
          transformOrigin: "top",
          repeat: -1,
          yoyo: true,
          duration: 1.1,
          ease: "sine.inOut",
        });
      });
      return () => mm.revert();
    },
    { scope: container, dependencies: [imgReady] }
  );

  const hold = imgReady ? "" : "invisible";

  return (
    <section
      ref={container}
      className="relative z-0 h-screen min-h-[600px] w-full overflow-hidden bg-[#1a1030]"
    >
      {/* Full-bleed, high-res painterly background */}
      <div ref={bgRef} className="absolute inset-x-0 -top-[5%] h-[110%] will-change-transform">
        <img
          src={IMG}
          alt="Two runners at sunset on the city waterfront"
          className={`nb-img h-full w-full object-cover object-center ${hold}`}
          decoding="async"
          loading="eager"
          onLoad={() => setImgReady(true)}
          onError={() => setImgReady(true)} // never hold the hero hostage to a 404
        />
        {/* Whisper of film grain for texture */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06] mix-blend-overlay"
          style={{ backgroundImage: NOISE, backgroundSize: "160px 160px" }}
        />
      </div>

      {/* Legibility */}
      <div className="pointer-events-none absolute inset-0 bg-black/15" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(0,0,0,0.4))]" />

      {/* Headline — left-aligned block */}
      <div className="relative z-10 flex h-full flex-col items-start justify-start px-6 pt-[22vh] md:justify-center md:px-10 md:pt-28">
        <h1
          className={`text-left font-grotesk uppercase leading-[0.95] tracking-tight text-white drop-shadow-[0_2px_28px_rgba(0,0,0,0.5)] ${hold}`}
        >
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
          <span className="block overflow-hidden pb-2">
            <span className="nb-line-inner block font-condiment normal-case leading-[0.85] tracking-normal text-[#FFB84D] text-[clamp(3.4rem,7.2vw,6.4rem)]">
              Wrapped<span className="text-white">.</span>
            </span>
          </span>
        </h1>

        {/* Mobile has no CTA in the nav bar (it lives in the menu), so the
            first screen carries the primary action itself. */}
        <button
          onClick={() => (signedIn ? navigate("/dashboard") : initiateStravaLogin())}
          className={`nb-cue mt-8 rounded-full bg-[#FC4C02] px-7 py-3.5 font-grotesk text-base uppercase tracking-widest text-white shadow-[0_8px_24px_-8px_rgba(252,76,2,0.7)] transition-transform duration-150 active:scale-[0.97] md:hidden ${hold}`}
        >
          {signedIn ? "Open dashboard" : "Connect Strava"}
        </button>

        {/* Scroll cue sits right under the headline now, clear of the cards */}
        <div className="nb-cue mt-10 hidden flex-col items-center gap-3 md:flex">
          <span className="font-mono text-[10px] uppercase tracking-[0.4em] text-white/70">
            Scroll
          </span>
          <span className="nb-cue-line h-9 w-px bg-white/50" />
        </div>
      </div>
    </section>
  );
};

export default Hero;
