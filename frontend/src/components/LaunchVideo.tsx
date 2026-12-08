import { useEffect, useRef, useState } from "react";
import { Play, Pause, Volume2, VolumeX } from "lucide-react";
import { useReveal } from "@/lib/gsap";

const SRC = "/launch/runwrapped-launch.mp4";
const POSTER = "/launch/runwrapped-launch-poster.webp";

/**
 * The launch video, right under the hero. It only downloads once it is near
 * the screen, plays muted while in view and pauses when scrolled away.
 * Reduced-motion visitors get the poster and a play button instead.
 */
const LaunchVideo = () => {
  const section = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const userPaused = useRef(false);
  useReveal(section);

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const load = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: "600px 0px" });
    const view = new IntersectionObserver(
      ([e]) => {
        const v = video.current;
        if (!v) return;
        if (e.isIntersecting && !still && !userPaused.current) v.play().catch(() => {});
        if (!e.isIntersecting) v.pause();
      },
      { threshold: 0.45 }
    );
    load.observe(el);
    view.observe(el);
    return () => { load.disconnect(); view.disconnect(); };
  }, []);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) { userPaused.current = false; v.play().catch(() => {}); }
    else { userPaused.current = true; v.pause(); }
  };

  const toggleSound = () => {
    const v = video.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
    if (!v.muted && v.paused) { userPaused.current = false; v.play().catch(() => {}); }
  };

  return (
    <section ref={section} id="watch" className="relative overflow-hidden bg-[#0B0910] px-4 pb-20 pt-16 md:px-6 md:pb-28 md:pt-24">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_45%_at_50%_55%,rgba(255,184,77,0.10),transparent_70%)]" />

      <div className="relative mx-auto max-w-5xl">
        <div data-reveal className="mb-8 flex flex-col items-center text-center md:mb-10">
          <span className="font-mono text-[11px] uppercase tracking-[0.35em] text-[#FFB84D]">/ under a minute, no login</span>
          <h2 className="mt-4 font-grotesk text-4xl uppercase leading-[0.95] tracking-tight text-white md:text-6xl">
            See your wrap <span className="font-condiment normal-case tracking-normal text-[#FFB84D]">before</span> you connect
          </h2>
        </div>

        <div data-reveal="0.1" className="group relative overflow-hidden rounded-[20px] border border-white/10 bg-black shadow-[0_30px_120px_-30px_rgba(255,184,77,0.35)] md:rounded-[28px]">
          <video
            ref={video}
            src={near ? SRC : undefined}
            poster={POSTER}
            muted
            loop
            playsInline
            preload="none"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onClick={toggle}
            className="block aspect-video w-full cursor-pointer object-cover"
            aria-label="RunWrapped launch video: race mode and the card board, recorded from the app"
          />

          {!playing && (
            <button
              onClick={toggle}
              aria-label="Play video"
              className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors hover:bg-black/10"
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#FFB84D] text-black shadow-[0_10px_40px_-8px_rgba(255,184,77,0.8)] transition-transform duration-200 hover:scale-105 active:scale-95 md:h-24 md:w-24">
                <Play className="h-8 w-8 translate-x-[2px] fill-current" />
              </span>
            </button>
          )}

          <div className="absolute bottom-3 right-3 flex gap-2 md:bottom-5 md:right-5">
            {playing && (
              <button
                onClick={toggle}
                aria-label="Pause video"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/60 md:h-10 md:w-10 text-white backdrop-blur transition hover:border-[#FFB84D] hover:text-[#FFB84D] active:scale-95"
              >
                <Pause className="h-4 w-4 fill-current" />
              </button>
            )}
            <button
              onClick={toggleSound}
              aria-label={muted ? "Turn sound on" : "Mute"}
              className="inline-flex h-8 items-center gap-2 rounded-full border border-white/15 bg-black/60 px-3 md:h-10 md:px-4 font-mono text-[10px] uppercase tracking-[0.25em] text-white backdrop-blur transition hover:border-[#FFB84D] hover:text-[#FFB84D] active:scale-95"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span className="hidden sm:inline">{muted ? "Sound on" : "Mute"}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default LaunchVideo;
