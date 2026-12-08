import { useEffect, useRef, useState } from "react";
import PoweredByStrava from "@/components/PoweredByStrava";
import { Link } from "react-router-dom";
import { CalendarDays, ArrowUpRight, Lock, Footprints, Play } from "lucide-react";
import { currentWrapYear } from "@/utils/wrapYear";
import Navigation from "@/components/Navigation";
import Starfield from "@/components/Starfield";
import { OOB_FEATHER, OOB_SHADOW } from "@/components/wrapCards";
import { gsap, useGSAP } from "@/lib/gsap";

type Section = {
  title: string;
  blurb: string;
  to?: string;
  Icon: typeof CalendarDays;
  bg: string;
  ink: string;
  sub: string;
  panel: string;
  wide?: boolean;
  soon?: boolean;
  /** Out-of-bounds mascot artwork that breaks out of the card's top edge. */
  mascot?: string;
  mascotAlt?: string;
};

const SECTIONS: Section[] = [
  {
    title: "Monthly Recap",
    blurb: "Race through your month in 3D: distance, streaks and the month's best run.",
    to: "/recap/race",
    Icon: CalendarDays,
    bg: "#1C2A72", ink: "#EAF0FF", sub: "#A9B6E8", panel: "rgba(255,255,255,0.10)",
    wide: true,
    mascot: "/oob-mascot-runner.webp",
    mascotAlt: "Golden retriever runner mascot bursting out of the card",
  },
  {
    title: "Your Year",
    blurb: "Run your whole year back in 3D. Cross the line and every card is waiting for you.",
    to: "/wrap/race",
    Icon: Footprints,
    bg: "#7A2A1F", ink: "#FFF1E8", sub: "#F2B9A3", panel: "rgba(255,255,255,0.10)",
    wide: true,
  },
];

const Tile = ({ s }: { s: Section }) => {
  const body = (
    <>
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(ellipse 90% 55% at 50% -10%, rgba(255,255,255,0.22), transparent 60%)" }}
      />
      <div className="relative z-10 flex h-full flex-col">
        <div className="flex items-start justify-between">
          <span
            className="flex h-12 w-12 items-center justify-center rounded-2xl"
            style={{ background: s.panel }}
          >
            <s.Icon className="h-6 w-6" style={{ color: s.ink }} strokeWidth={2} />
          </span>

          {s.soon ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em]"
              style={{ background: s.panel, color: s.sub }}
            >
              <Lock className="h-3 w-3" /> Soon
            </span>
          ) : (
            <ArrowUpRight
              className="h-6 w-6 transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-1"
              style={{ color: s.sub }}
            />
          )}
        </div>

        {/* Text is width-constrained on mascot tiles so the artwork owns the right side */}
        <div className={`mt-auto pt-10 ${s.mascot ? "md:max-w-[46%]" : ""}`}>
          <h2
            className="font-grotesk text-3xl uppercase leading-[0.95] tracking-tight md:text-4xl"
            style={{ color: s.ink }}
          >
            {s.title}
          </h2>
          <p className="mt-3 max-w-sm font-mono text-sm leading-relaxed" style={{ color: s.sub }}>
            {s.blurb}
          </p>
        </div>
      </div>
    </>
  );

  // The card keeps overflow-hidden for its own washes; the mascot lives one
  // layer above as a positioned sibling, so it genuinely breaks the bounds.
  const cardCls =
    `hub-tile group relative flex min-h-[240px] flex-col overflow-hidden rounded-[24px] border p-7 md:min-h-[260px] md:p-8 ` +
    (s.soon ? "cursor-default" : "transition-transform duration-300 hover:-translate-y-1.5");

  const wrapCls =
    `group relative ` +
    (s.wide ? "md:col-span-2 " : "") +
    (s.mascot ? "mt-14 md:mt-20 " : "");

  const style = { background: s.bg, borderColor: "rgba(255,255,255,0.10)" } as React.CSSProperties;

  const mascot = s.mascot ? (
    <img
      src={s.mascot}
      alt={s.mascotAlt ?? ""}
      aria-hidden={s.mascotAlt ? undefined : true}
      loading="lazy"
      className="hub-tile pointer-events-none absolute -top-16 right-0 z-20 w-64 select-none transition-transform duration-300 group-hover:-rotate-1 group-hover:scale-[1.04] sm:-top-20 sm:w-80 md:-right-6 md:-top-24 md:w-[24rem]"
      style={{ ...OOB_FEATHER, filter: OOB_SHADOW }}
    />
  ) : null;

  const card = (
    <div className={cardCls} style={style}>
      {body}
    </div>
  );

  return s.to ? (
    <Link to={s.to} className={wrapCls}>
      {card}
      {mascot}
    </Link>
  ) : (
    <div className={wrapCls} style={undefined} aria-disabled>
      {card}
      {mascot}
    </div>
  );
};

const Hub = () => {
  const root = useRef<HTMLElement>(null);
  const [profile, setProfile] = useState<any>(null);

  useEffect(() => {
    const p = localStorage.getItem("strava_profile");
    if (p) {
      try {
        setProfile(JSON.parse(p));
      } catch {
        /* ignore malformed cache */
      }
    }
  }, []);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap
          .timeline({ defaults: { ease: "power3.out" } })
          .from(".hub-head", { autoAlpha: 0, y: 24, stagger: 0.1, duration: 0.7 })
          .from(
            ".hub-tile",
            { autoAlpha: 0, y: 40, scale: 0.97, stagger: 0.09, duration: 0.7, clearProps: "transform" },
            "-=0.35"
          );
      });
      return () => mm.revert();
    },
    { scope: root }
  );

  const name = profile?.firstname ? String(profile.firstname).toUpperCase() : "ATHLETE";

  return (
    <main ref={root} className="relative min-h-screen overflow-hidden bg-[#05040a] text-white">
      <Starfield className="pointer-events-none absolute inset-0 h-full w-full" density={2.4} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(142,123,232,0.12),transparent_60%)]" />

      <Navigation />

      <div className="relative z-10 mx-auto max-w-6xl px-6 pb-24 pt-32 md:pt-36">
        <span className="hub-head font-mono text-[11px] uppercase tracking-[0.35em] text-[#FFB84D]">
          / your dashboard
        </span>
        <h1 className="hub-head mt-4 font-grotesk text-5xl uppercase leading-[0.9] tracking-tight text-white md:text-7xl">
          Hey {name},
          <br />
          <span className="font-condiment lowercase tracking-normal text-[#FFB84D]">where to?</span>
        </h1>
        <p className="hub-head mt-5 max-w-xl font-mono text-sm leading-relaxed text-white/60">
          Every part of your running story, in one place.
        </p>
        <div className="hub-head mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
          <Link
            to="/wrap/race"
            className="group inline-flex items-center gap-3 rounded-full bg-[#FFB84D] py-2 pl-2 pr-7 font-mono text-sm font-bold uppercase tracking-[0.2em] text-black shadow-[0_10px_40px_-10px_rgba(255,184,77,0.6)] transition hover:bg-[#ffc76e] active:scale-[0.97]"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black text-[#FFB84D] transition-transform duration-300 group-hover:scale-110">
              <Play className="h-4 w-4 translate-x-[1px] fill-current" />
            </span>
            Start your {currentWrapYear()} race
          </Link>
          <span className="font-mono text-xs text-white/45">3D, about a minute. Your cards wait at the finish.</span>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2">
          {SECTIONS.map((s) => (
            <Tile key={s.title} s={s} />
          ))}
        </div>
        <div className="hub-head mt-8 flex flex-col gap-4 font-mono text-xs leading-relaxed text-white/50 md:flex-row md:items-center md:justify-between">
          <Link to="/wrap" className="text-[#FFB84D] underline decoration-[#FFB84D]/40 underline-offset-4 hover:decoration-[#FFB84D]">
            Already raced? Jump straight to your cards →
          </Link>
          <PoweredByStrava />
          <p className="max-w-md">Runs only. We read your runs and nothing else: no rides, walks, swims, routes or messages. Your runs are never saved on our servers.</p>
        </div>
      </div>
    </main>
  );
};

export default Hub;
