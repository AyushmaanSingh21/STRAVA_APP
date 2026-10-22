import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, RotateCcw, MapPin, Globe, Rocket, Flame, Zap,
  Trophy, Crown, Star, Medal, Leaf,
} from "lucide-react";
import { gsap, useGSAP, ScrollTrigger } from "@/lib/gsap";
import { getAthleteProfile, getAllActivities, getAthleteClubs } from "@/services/stravaAPI";
import { isMockMode, getMockProfile, getMockActivities, getMockClubs } from "@/utils/mockData";
import { assignAnimal } from "@/utils/animalPersonality";
import { isRunActivity } from "@/utils/activityTypes";
import { Card, StatBody, Script, Label, pickDistanceAnalogy, fmtPace, OOB_FEATHER, OOB_SHADOW } from "@/components/wrapCards";
import RunMapViz from "@/components/RunMapViz";
import Starfield from "@/components/Starfield";
import maskImage from "@/assets/paoel.jpg";

// The Great Wall backdrop — your shot in frontend/public/great-wall.png.
// Landscape 1524×1032; if any future swap frames differently, tweak bgOpacity
// or the card's bg position via `backgroundPosition` in Card's bgImage layer.
const GREAT_WALL_BG = "/great-wall.png";

// Falling red maples for the Great Wall card — pure CSS, gentle depth (a few
// softened leaves blur-read as nearer/further).
const LEAF_COLORS = ["#B33A22", "#C0392B", "#D98032", "#8E2F1B"];
const ChinaLeaves = () => {
  const leaves = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        left: (i * 61.8) % 100,
        delay: -(Math.random() * 10),
        dur: 7 + Math.random() * 5,
        size: Math.round(16 + Math.random() * 20),
        soft: i % 3 === 0,
        color: LEAF_COLORS[i % LEAF_COLORS.length],
      })),
    []
  );
  return (
    <>
      {leaves.map((l, i) => (
        <span
          key={i}
          aria-hidden
          className="absolute top-0 block"
          style={{
            left: `${l.left}%`,
            opacity: 0,
            animation: `leaf-fall ${l.dur}s linear ${l.delay}s infinite`,
            filter: l.soft ? "blur(1.5px)" : undefined,
          }}
        >
          <Leaf size={l.size} fill={l.color} color={l.color} strokeWidth={0} style={{ transform: `rotate(${(i * 137) % 360}deg)` }} />
        </span>
      ))}
    </>
  );
};

// Snowfall for the Hannibal Alps card — slow dots with tiny sway, every 3rd
// flake blurred for depth; stays gentle so the copy keeps priority.
const AlpineSnow = () => {
  const flakes = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        left: (i * 47.1) % 100,
        delay: -(Math.random() * 22),
        dur: 13 + Math.random() * 9,
        size: Math.round(3 + Math.random() * 6),
        soft: i % 3 === 0,
        op: 0.5 + Math.random() * 0.4,
      })),
    []
  );
  return (
    <>
      {flakes.map((f, i) => (
        <span
          key={i}
          aria-hidden
          className="absolute top-0 block h-3 w-3"
          style={{
            left: `${f.left}%`,
            opacity: 0,
            animation: `snow-fall ${f.dur}s linear ${f.delay}s infinite`,
          }}
        >
          <span
            className="block rounded-full bg-white"
            style={{ width: f.size, height: f.size, opacity: f.op, filter: f.soft ? "blur(1.5px)" : "blur(0.3px)" }}
          />
        </span>
      ))}
    </>
  );
};

// ---------- data ----------

const useWrapData = () => {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [activities, setActivities] = useState<any[]>([]);
  const [clubs, setClubs] = useState<any[]>([]);

  useEffect(() => {
    const load = async () => {
      if (isMockMode()) {
        setProfile(getMockProfile());
        setActivities(getMockActivities());
        setClubs(getMockClubs());
        setLoading(false);
        return;
      }
      const prof = await getAthleteProfile();
      if (!prof) {
        setLoading(false);
        return;
      }
      setProfile(prof);
      setClubs((await getAthleteClubs()) || []);
      setActivities((await getAllActivities(2025)) || []);
      setLoading(false);
    };
    load();
  }, []);

  return { loading, profile, activities, clubs };
};

const useWrapStats = (activities: any[], profile: any) =>
  useMemo(() => {
    // Run-only: Walk/Ride/etc. must never inflate totals (see PHASE-2-PLAN §3).
    const runs = activities.filter(isRunActivity);
    if (!runs.length) return null;

    const totalKm = runs.reduce((s, a) => s + (a.distance || 0), 0) / 1000;
    const totalMinutes = Math.floor(runs.reduce((s, a) => s + (a.moving_time || 0), 0) / 60);
    const calories = Math.round(runs.reduce((acc, c) => {
      if (c.calories) return acc + c.calories;
      if (c.kilojoules) return acc + c.kilojoules * 0.239;
      return acc + (c.distance || 0) / 1000 * 60;
    }, 0));
    const elevation = Math.round(runs.reduce((s, a) => s + (a.total_elevation_gain || 0), 0));

    const paceOf = (a: any) => (a.moving_time / 60) / (a.distance / 1000);
    const fastest = [...runs].sort((a, b) => (b.average_speed || 0) - (a.average_speed || 0))[0];
    const topLongestRuns = [...runs].sort((a, b) => (b.distance || 0) - (a.distance || 0)).slice(0, 3);
    const firstRun = [...runs].sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime())[0];

    const monthMap: Record<number, number> = {};
    runs.forEach((a) => {
      const m = new Date(a.start_date_local).getMonth();
      monthMap[m] = (monthMap[m] || 0) + 1;
    });
    const bestMonthIdx = Object.entries(monthMap).sort((a, b) => (b[1] as number) - (a[1] as number))[0]?.[0];
    const bestMonthName = new Date(2025, Number(bestMonthIdx)).toLocaleString("en-US", { month: "long" });
    const bestMonthCount = monthMap[Number(bestMonthIdx)] || 0;

    const runDates = new Set(runs.map((a) => new Date(a.start_date_local).toISOString().split("T")[0]));

    const dates = runs.map((a) => new Date(a.start_date));
    const weeks = Math.max(1, Math.ceil(
      (Math.max(...dates.map((d) => d.getTime())) - Math.min(...dates.map((d) => d.getTime()))) / (1000 * 60 * 60 * 24 * 7)
    ));
    const avgPace = runs.length ? runs.reduce((s, a) => s + paceOf(a), 0) / runs.length : 10;
    const animal = assignAnimal(avgPace, totalKm / weeks);

    let beats = 0, steps = 0;
    runs.forEach((a) => {
      const mins = (a.moving_time || 0) / 60;
      beats += (a.average_heartrate || 150) * mins;
      const cadence = a.average_cadence || 0;
      steps += (cadence < 100 ? (cadence || 80) * 2 : cadence || 160) * mins;
    });

    return {
      totalKm, totalMinutes, calories, elevation, fastest, topLongestRuns, firstRun,
      bestMonthName, bestMonthCount, runDates, animal, weeks,
      beats: Math.round(beats), steps: Math.round(steps),
      city: profile?.city || "YOUR CITY",
    };
  }, [activities, profile]);

const useBadges = (activities: any[]) =>
  useMemo(() => {
    const runs = activities.filter(isRunActivity);
    if (!runs.length) return [];
    const totalDistanceKm = runs.reduce((s, a) => s + (a.distance || 0), 0) / 1000;
    const totalRuns = runs.length;
    const longestRunKm = Math.max(...runs.map((a) => a.distance || 0)) / 1000;

    const uniqueDates = [...new Set(runs.map((a) => new Date(a.start_date_local).toISOString().split("T")[0]))].sort();
    let maxStreak = 0, current = 0, prev: string | null = null;
    for (const d of uniqueDates) {
      if (prev) {
        const diff = Math.ceil(Math.abs(new Date(d).getTime() - new Date(prev).getTime()) / 86400000);
        current = diff === 1 ? current + 1 : 1;
      } else current = 1;
      maxStreak = Math.max(maxStreak, current);
      prev = d;
    }

    return [
      { id: "dist_25", title: "25 KM CLUB", desc: "Total Distance", Icon: MapPin, color: "text-cyan-400", glow: "rgba(34,211,238,0.15)", unlocked: totalDistanceKm >= 25, current: totalDistanceKm, required: 25 },
      { id: "dist_50", title: "HALF CENTURY", desc: "50km Total", Icon: Globe, color: "text-blue-400", glow: "rgba(96,165,250,0.15)", unlocked: totalDistanceKm >= 50, current: totalDistanceKm, required: 50 },
      { id: "dist_100", title: "CENTURION", desc: "100km Total", Icon: Rocket, color: "text-purple-400", glow: "rgba(192,132,252,0.15)", unlocked: totalDistanceKm >= 100, current: totalDistanceKm, required: 100 },
      { id: "streak_5", title: "ON FIRE", desc: "5 Day Streak", Icon: Flame, color: "text-orange-400", glow: "rgba(251,146,60,0.15)", unlocked: maxStreak >= 5, current: maxStreak, required: 5 },
      { id: "streak_10", title: "UNSTOPPABLE", desc: "10 Day Streak", Icon: Zap, color: "text-yellow-400", glow: "rgba(250,204,21,0.15)", unlocked: maxStreak >= 10, current: maxStreak, required: 10 },
      { id: "single_5k", title: "5K FINISHER", desc: "Single Run", Icon: Trophy, color: "text-emerald-400", glow: "rgba(52,211,153,0.15)", unlocked: longestRunKm >= 5, current: longestRunKm, required: 5 },
      { id: "single_10k", title: "10K WARRIOR", desc: "Single Run", Icon: Crown, color: "text-indigo-400", glow: "rgba(129,140,248,0.15)", unlocked: longestRunKm >= 10, current: longestRunKm, required: 10 },
      { id: "runs_25", title: "REGULAR", desc: "25 Total Runs", Icon: Star, color: "text-violet-400", glow: "rgba(167,139,250,0.15)", unlocked: totalRuns >= 25, current: totalRuns, required: 25 },
      { id: "runs_50", title: "VETERAN", desc: "50 Total Runs", Icon: Medal, color: "text-rose-400", glow: "rgba(251,113,133,0.15)", unlocked: totalRuns >= 50, current: totalRuns, required: 50 },
    ];
  }, [activities]);

// ---------- page ----------

const Wrap = () => {
  const { loading, profile, activities, clubs } = useWrapData();
  // Run-only view of the year: every count below (pixel grid, totals card)
  // derives from this list, so non-run sports never appear.
  const runActivities = useMemo(() => activities.filter(isRunActivity), [activities]);
  const stats = useWrapStats(runActivities, profile);
  const badges = useBadges(runActivities);
  const rootRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const snapPointsRef = useRef<number[]>([]);
  const [active, setActive] = useState(0);

  const userName = profile?.firstname ? String(profile.firstname).toUpperCase() : "ATHLETE";
  const handle = profile?.username ? `@${profile.username}` : "@athlete";
  const cardCount = stats ? 20 : 0;

  const goTo = (i: number) => {
    const st = ScrollTrigger.getAll().find((t) => t.vars?.id === "wrapPin");
    if (!st || cardCount < 2) return;
    const clamped = Math.max(0, Math.min(cardCount - 1, i));
    const p = snapPointsRef.current[clamped] ?? clamped / (cardCount - 1);
    window.scrollTo({ top: st.start + p * (st.end - st.start), behavior: "smooth" });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goTo(active + 1);
      if (e.key === "ArrowLeft") goTo(active - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, cardCount]);

  // focus effect: one card at a time
  useEffect(() => {
    if (loading || !trackRef.current) return;
    const cards = trackRef.current.querySelectorAll<HTMLElement>("[data-card]");
    cards.forEach((c, i) => {
      const d = Math.abs(i - active);
      gsap.to(c, {
        scale: d === 0 ? 1 : 0.85,
        autoAlpha: d === 0 ? 1 : d === 1 ? 0.25 : 0.08,
        filter: d === 0 ? "blur(0px)" : "blur(4px)",
        duration: 0.55,
        ease: "power2.out",
        overwrite: "auto",
      });
    });
  }, [active, loading, stats]);

  useGSAP(
    () => {
      if (loading || !stats || !trackRef.current) return;
      const track = trackRef.current;
      const cards = gsap.utils.toArray<HTMLElement>("[data-card]");
      if (!cards.length) return;

      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const vw = () => window.innerWidth;
        const centerOf = (c: HTMLElement) => c.offsetLeft + c.offsetWidth / 2;
        const first = () => centerOf(cards[0]);
        const last = () => centerOf(cards[cards.length - 1]);
        // Total horizontal travel = distance between first and last card centres.
        const span = () => Math.max(1, last() - first());

        // Each card's snap progress = how far its centre sits between the
        // first and last centres. Evenly spaced, one entry per card.
        const computeSnapPoints = () => {
          const f = first();
          const sp = span();
          snapPointsRef.current = cards.map((c) => (centerOf(c) - f) / sp);
        };
        computeSnapPoints();

        // Start with card 1 centred, end with the last card centred.
        const tween = gsap.fromTo(
          track,
          { x: () => vw() / 2 - first() },
          {
            x: () => vw() / 2 - last(),
            ease: "none",
            scrollTrigger: {
              id: "wrapPin",
              trigger: rootRef.current,
              start: "top top",
              end: () => `+=${span()}`,
              pin: true,
              scrub: 1,
              invalidateOnRefresh: true,
              onRefresh: computeSnapPoints,
              snap: {
                snapTo: (v: number) =>
                  snapPointsRef.current.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a), 0),
                duration: { min: 0.2, max: 0.5 },
                ease: "power1.inOut",
              },
              onUpdate: (self) => {
                const pts = snapPointsRef.current;
                let nearest = 0;
                pts.forEach((p, i) => {
                  if (Math.abs(p - self.progress) < Math.abs(pts[nearest] - self.progress)) nearest = i;
                });
                setActive(nearest);
              },
            },
          }
        );

        gsap.utils.toArray<HTMLElement>("[data-count]").forEach((el) => {
          const target = parseFloat(el.dataset.count || "0");
          const decimals = parseInt(el.dataset.decimals || "0", 10);
          const suffix = el.dataset.suffix || "";
          const obj = { v: 0 };
          ScrollTrigger.create({
            trigger: el,
            containerAnimation: tween,
            start: "left 95%",
            once: true,
            onEnter: () =>
              gsap.to(obj, {
                v: target,
                duration: 1.6,
                ease: "power2.out",
                onUpdate: () => {
                  el.textContent =
                    obj.v.toLocaleString("en-US", {
                      minimumFractionDigits: decimals,
                      maximumFractionDigits: decimals,
                    }) + suffix;
                },
              }),
          });
        });

        gsap.utils.toArray<HTMLElement>("[data-grow]").forEach((el) => {
          gsap.fromTo(
            el,
            { scaleX: 0 },
            {
              scaleX: parseFloat(el.dataset.grow || "0") / 100,
              transformOrigin: "left",
              duration: 1,
              ease: "power3.out",
              scrollTrigger: { trigger: el, containerAnimation: tween, start: "left 95%", once: true },
            }
          );
        });

        // big-number entrance: zoom + focus-in, pairs with the count-up
        gsap.utils.toArray<HTMLElement>("[data-zoom]").forEach((el) => {
          gsap.fromTo(
            el,
            { scale: 1.45, opacity: 0.15, filter: "blur(10px)" },
            {
              scale: 1, opacity: 1, filter: "blur(0px)",
              duration: 1.2, ease: "power3.out",
              scrollTrigger: { trigger: el, containerAnimation: tween, start: "left 95%", once: true },
            }
          );
        });
      });

      return () => mm.revert();
    },
    { scope: rootRef, dependencies: [loading, stats] }
  );

  // ---------- render ----------

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0e0d12]">
        <div className="text-center">
          <p className="font-mono text-xs uppercase tracking-[0.4em] text-white/40">/ loading</p>
          <p className="mt-3 font-grotesk text-4xl uppercase text-white">Your 2025 <Script className="text-5xl">receipts</Script></p>
        </div>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-[#0e0d12] text-center text-white">
        <p className="font-mono text-xs uppercase tracking-[0.4em] text-white/40">/ empty</p>
        <p className="font-grotesk text-4xl uppercase">No 2025 runs found</p>
        <p className="font-mono text-sm text-white/50">Log a run on Strava and come back.</p>
        <Link to="/" className="mt-2 rounded-full bg-[#FFB84D] px-6 py-2 font-mono text-xs uppercase tracking-[0.2em] text-black">
          Back home
        </Link>
      </div>
    );
  }

  const s = stats;
  const longestKm = s.topLongestRuns[0] ? s.topLongestRuns[0].distance / 1000 : 0;
  const animalStats = ({ falcon: { speed: 95, stamina: 70, spirit: 85, habitat: "High Altitude" },
    cheetah: { speed: 100, stamina: 50, spirit: 80, habitat: "The Track" },
    wolf: { speed: 75, stamina: 90, spirit: 95, habitat: "Endless Roads" },
    dog: { speed: 60, stamina: 80, spirit: 100, habitat: "The Park" },
    turtle: { speed: 40, stamina: 100, spirit: 100, habitat: "The Long Haul" },
  } as any)[s.animal.id] || { speed: 50, stamina: 50, spirit: 50, habitat: "Unknown" };

  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const year = 2025;

  return (
    <main ref={rootRef} className="relative h-screen w-full overflow-hidden bg-[#05040a] text-white">
      {/* Deep-space backdrop: drifting starfield + soft nebula glows */}
      <Starfield className="pointer-events-none absolute inset-0 h-full w-full" density={2.4} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(142,123,232,0.12),transparent_60%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_50%_40%_at_85%_110%,rgba(255,184,77,0.08),transparent_60%)]" />

      {/* top bar */}
      <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-6 py-4 font-mono text-[11px] uppercase tracking-[0.3em] md:px-10">
        <div className="flex items-center gap-4">
          <span className="text-white/70">{handle}</span>
          <span className="text-[#FFB84D]">/ 2025 wrapped</span>
        </div>
        <nav className="hidden items-center gap-2 md:flex">
          {Array.from({ length: cardCount }).map((_, i) => (
            <button
              key={i}
              onClick={() => goTo(i)}
              aria-label={`Go to card ${i + 1}`}
              className={`h-1 rounded-full transition-all duration-300 ${
                i === active ? "w-7 bg-[#FFB84D]" : "w-1 bg-white/20 hover:bg-white/50"
              }`}
            />
          ))}
        </nav>
      </header>

      {/* horizontal track */}
      <div className="flex h-full items-center overflow-hidden">
        <div ref={trackRef} className="flex items-center gap-[6vw] px-[14vw] will-change-transform">

          {/* 1 · INTRO — wide split: text left, OOB mascot right */}
          <Card index={1} label="The intro" bold="navy" wide className="!overflow-visible">
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[24px] opacity-[0.05] mix-blend-soft-light"
              style={{ backgroundImage: `url(${maskImage})`, backgroundSize: "cover", backgroundPosition: "center", filter: "grayscale(60%)" }} />
            <div className="relative grid flex-1 grid-cols-1 items-center gap-4 md:grid-cols-[1fr_1fr]">
              <div className="relative z-10 flex h-full flex-col justify-center text-left">
                <p className="font-mono text-xs uppercase tracking-[0.35em] text-white/50">Hey</p>
                <h1 className="mt-2 font-grotesk text-6xl uppercase leading-[0.95] text-white md:text-7xl">{userName}</h1>
                <p className="mt-4 font-condiment text-4xl text-[#FFB84D] md:text-5xl">let's see how your 2025 ran.</p>
                <div className="mt-8 space-y-1.5 font-grotesk text-2xl uppercase text-white/80">
                  <p>Every mile.</p>
                  <p>Every choice.</p>
                  <p className="text-[#FFB84D]">Every time you showed up.</p>
                </div>
                <div className="flex items-center gap-3 pt-8 font-mono text-[10px] uppercase tracking-[0.3em] text-white/35">
                  <span className="h-px w-8 bg-white/15" />
                  scroll <ArrowRight className="h-3.5 w-3.5 animate-pulse" />
                </div>
              </div>
              <div className="relative min-h-[220px] md:min-h-[420px]">
                <div className="absolute left-1/2 top-1/2 h-[70%] w-[70%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#FFB84D]/15 blur-[70px]" />
                <img
                  src="/oob-mascot-runner.png"
                  alt=""
                  aria-hidden
                  loading="eager"
                  className="absolute -top-24 right-[-3rem] z-10 w-[440px] max-w-none rotate-2 select-none md:-top-32 md:w-[600px]"
                  style={{ ...OOB_FEATHER, filter: OOB_SHADOW }}
                />
              </div>
            </div>
          </Card>

          {/* 2 · DISTANCE — Great Wall scene: parchment, vermillion, red sun, falling maples */}
          <Card
            index={2}
            label="Distance"
            bold="china"
            fill
            bgImage={GREAT_WALL_BG}
            bgOpacity={0.45}
            washOpacity={0.45}
          >
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {/* red sun over the wall */}
              <div
                className="absolute right-[6%] top-[4%] h-36 w-36 rounded-full"
                style={{ background: "radial-gradient(circle, #E2572E 0%, #E2572E 36%, rgba(226,87,46,0.35) 50%, transparent 68%)", opacity: 0.45, filter: "blur(1px)" }}
              />
              {/* valley mist rising from the bottom, in the parchment tone */}
              <div className="absolute inset-x-0 bottom-0 h-2/5" style={{ background: "linear-gradient(to top, rgba(246,232,207,0.7), transparent)" }} />
              {/* falling leaves */}
              <ChinaLeaves />
            </div>
            <StatBody bold="china" eyebrow="Total distance" unit="kilometers" unitInline
              value={<div data-zoom><span data-count={s.totalKm} data-decimals="1">0</span></div>}>
              {(() => {
                const a = pickDistanceAnalogy(s.totalKm);
                const done = a.times >= 1;
                const isWall = a.label === "Great Wall of China";
                return (
                  <div>
                    <p className="font-ink text-xl leading-tight text-[#5B1A0E] md:text-2xl">
                      Your runs, measured against {isWall ? "the Great Wall" : a.label}.
                    </p>
                    <p className="mt-2 font-ink leading-[0.95] text-[#5B1A0E]">
                      <span className="text-6xl md:text-7xl">
                        {done ? (
                          <span data-count={a.times} data-decimals="1" data-suffix="×">0</span>
                        ) : (
                          <span data-count={a.pct} data-suffix="%">0</span>
                        )}
                      </span>{" "}
                      <span className="text-4xl md:text-5xl" style={{ fontFamily: "'Condiment', cursive" }}>
                        {isWall ? "of the wall" : done ? "smashed" : "there"}
                      </span>
                    </p>
                    <p className="mt-3 font-mono text-sm font-bold text-[#5B1A0E]">
                      That's how far your total running distance would take you along {isWall ? "the Wall" : a.label}.
                    </p>
                    <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-black/10">
                      <div
                        className="h-full rounded-full bg-[#5B1A0E]"
                        data-grow={Math.min(100, a.pct)}
                        style={{ width: `${Math.min(100, a.pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })()}
            </StatBody>
          </Card>

          {/* 3 · TIME — Fight Club scene: soap-pink palette, poster backdrop
              (landscape art, so the card runs a touch wider than the standard) */}
          <Card
            index={3}
            label="Time on feet"
            bold="grunge"
            bgImage="/fight-club.png"
            bgOpacity={0.55}
            washOpacity={0.3}
            className="w-[min(92vw,620px)]"
          >
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {/* soap-pink glow, off-center so the numbers get a spotlight */}
              <div
                className="absolute left-[4%] top-[5%] h-28 w-28 rounded-full"
                style={{ background: "radial-gradient(circle, #C33B6E 0%, #C33B6E 30%, rgba(195,59,110,0.3) 52%, transparent 70%)", opacity: 0.4, filter: "blur(2px)" }}
              />
              {/* bottom fade back into the tar-black card so text lands on calm ground */}
              <div className="absolute inset-x-0 bottom-0 h-1/3" style={{ background: "linear-gradient(to top, rgba(23,10,16,0.72), transparent)" }} />
            </div>
            <StatBody bold="grunge" eyebrow="Time on feet" unit="on your feet" unitInline
              value={
                <div data-zoom className="flex items-baseline gap-3">
                  <span data-count={Math.floor(s.totalMinutes / 60)}>0</span>
                  <span className="font-mono text-2xl tracking-[0.2em] text-[#F9E6EE]/50 md:text-3xl">h</span>
                  <span>{s.totalMinutes % 60}</span>
                  <span className="font-mono text-2xl tracking-[0.2em] text-[#F9E6EE]/50 md:text-3xl">m</span>
                </div>
              }>
              <div>
                <p className="font-ink text-xl font-bold leading-tight text-[#F9E6EE] md:text-2xl">
                  You spent {Math.floor(s.totalMinutes / 60)} hours on your feet.
                </p>
                <p className="mt-2 font-ink leading-[0.95] text-[#F9E6EE]">
                  <span className="text-6xl md:text-7xl">
                    <span data-count={s.totalMinutes / 139} data-decimals="1" data-suffix="×">0</span>
                  </span>{" "}
                  <span className="text-4xl md:text-5xl" style={{ fontFamily: "'Condiment', cursive" }}>
                    movies deep into Fight Club
                  </span>
                </p>
                <p className="mt-3 font-mono text-sm font-bold text-[#F9E6EE]">
                  The first rule of Fight Club? Apparently, you never stop running.
                </p>
              </div>
            </StatBody>
          </Card>

          {/* 4 · CALORIES — Pizza parlor scene: charcoal card, the art's own
              red/amber glowing through (sampled from pizza-run.png) */}
          <Card
            index={4}
            label="Energy"
            bold="oven"
            bgImage="/pizza-run.png"
            bgOpacity={0.55}
            washOpacity={0.35}
            className="w-[min(92vw,620px)]"
          >
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {/* oven-light amber glow, off-center */}
              <div
                className="absolute right-[8%] top-[6%] h-28 w-28 rounded-full"
                style={{ background: "radial-gradient(circle, #FCB230 0%, #FCB230 30%, rgba(252,178,48,0.3) 52%, transparent 70%)", opacity: 0.4, filter: "blur(2px)" }}
              />
              {/* bottom fade back into charcoal so the support line has calm ground */}
              <div className="absolute inset-x-0 bottom-0 h-1/3" style={{ background: "linear-gradient(to top, rgba(28,18,20,0.72), transparent)" }} />
            </div>
            <StatBody bold="oven" eyebrow="Energy burned" unit="calories" unitInline
              value={
                <div data-zoom><span data-count={s.calories}>0</span></div>
              }>
              <div>
                <p className="font-ink text-xl font-bold leading-tight text-[#FFF3E2] md:text-2xl">
                  <span data-count={Math.floor(s.calories / (285 * 8))}>0</span> pizzas' worth of calories.
                </p>
                <p className="mt-2 font-ink leading-[0.95] text-[#FFF3E2]">
                  <span className="text-6xl md:text-7xl">
                    <span data-count={s.calories / 285} data-decimals="0">0</span>
                  </span>{" "}
                  <span className="text-4xl md:text-5xl" style={{ fontFamily: "'Condiment', cursive" }}>
                    slices earned
                  </span>
                </p>
                <p className="mt-3 font-mono text-sm font-bold text-[#FFF3E2]">
                  We know what you're thinking.
                </p>
              </div>
            </StatBody>
          </Card>

          {/* 5 · LONGEST RUN — Hannibal's Alps scene: slate card, dawn gold
              from the art; exact copy per the write-up */}
          <Card
            index={5}
            label="Longest run"
            bold="alps"
            bgImage="/hannibal-alpine.png"
            bgOpacity={0.55}
            washOpacity={0.35}
            className="w-[min(92vw,620px)]"
          >
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {/* dawn gold over the pass, off-center */}
              <div
                className="absolute right-[6%] top-[4%] h-32 w-32 rounded-full"
                style={{ background: "radial-gradient(circle, #FCA850 0%, #FCA850 32%, rgba(252,168,80,0.3) 52%, transparent 70%)", opacity: 0.4, filter: "blur(2px)" }}
              />
              {/* valley fog in slate, easing the support line down */}
              <div className="absolute inset-x-0 bottom-0 h-1/3" style={{ background: "linear-gradient(to top, rgba(38,34,44,0.72), transparent)" }} />
              {/* drifting snow */}
              <AlpineSnow />
            </div>
            <StatBody bold="alps" eyebrow="Your longest run" unit="kilometers" unitInline
              value={<div data-zoom><span data-count={longestKm} data-decimals="1">0</span></div>}>
              <div>
                <p className="font-mono text-xs font-bold uppercase tracking-[0.3em] text-[#FCA850]">The Hannibal test</p>
                <p className="mt-2 font-ink text-4xl leading-tight text-[#F5EFE6] md:text-5xl">
                  Alpine-level determination
                </p>
                <p className="mt-3 font-mono text-sm font-bold text-[#F5EFE6]">
                  You didn't bring elephants. You brought endurance.
                </p>
              </div>
            </StatBody>
          </Card>

          {/* 6 · FASTEST — Savanna scene: warm dusk card, cheetah art glowing
              through; the fastest pace of the year */}
          <Card
            index={6}
            label="Fastest run"
            bold="savanna"
            bgImage="/Cheetah-Sprint.png"
            bgOpacity={0.55}
            washOpacity={0.35}
            className="w-[min(92vw,620px)]"
          >
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {/* sunset-coral glow, like the last golden hour light */}
              <div
                className="absolute right-[5%] top-[5%] h-32 w-32 rounded-full"
                style={{ background: "radial-gradient(circle, #E8825A 0%, #E8825A 30%, rgba(232,130,90,0.3) 52%, transparent 70%)", opacity: 0.4, filter: "blur(2px)" }}
              />
              {/* dusk haze rising so the tagline lands on calm ground */}
              <div className="absolute inset-x-0 bottom-0 h-1/3" style={{ background: "linear-gradient(to top, rgba(31,21,10,0.72), transparent)" }} />
            </div>
            <StatBody bold="savanna" eyebrow="Your fastest pace" unit="min/km" unitInline
              value={<div data-zoom>{s.fastest ? fmtPace(16.666666666667 / s.fastest.average_speed) : "--:--"}</div>}>
              <div>
                <p className="font-mono text-xs font-bold uppercase tracking-[0.3em] text-[#E8825A]">The Predator index</p>
                <p className="mt-2 font-ink text-4xl leading-tight text-[#FFEBCF] md:text-5xl">
                  Cheetah Mode: Activated
                </p>
                <p className="mt-3 font-mono text-sm font-bold text-[#FFEBCF]">
                  <span data-count={s.fastest ? +(s.fastest.average_speed * 3.6).toFixed(1) : 0} data-decimals="1">0</span> km/h. The savannah better watch out.
                </p>
              </div>
            </StatBody>
          </Card>

          {/* 7 · FIRST RUN */}
          <Card index={7} label="Where it began" bold="sky" wide>
            <div className="grid flex-1 grid-cols-1 items-center gap-8 md:grid-cols-2">
              <div className="dark-inset relative aspect-square max-h-[420px] w-full overflow-hidden rounded-2xl border border-[#4cc9f0]/25 bg-[#020617]">
                {s.firstRun?.map?.summary_polyline && (
                  <div className="absolute inset-0 opacity-90 mix-blend-screen contrast-125 brightness-110">
                    <RunMapViz activity={s.firstRun} />
                  </div>
                )}
                <div className="absolute bottom-3 left-3 rounded-md border border-white/10 bg-black/60 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.25em] text-white/90 backdrop-blur">
                  First run map
                </div>
              </div>
              <div className="space-y-5">
                <p className="font-mono text-xs uppercase tracking-[0.3em] text-[#4cc9f0]">
                  {new Date(s.firstRun.start_date).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
                </p>
                <h3 className="font-grotesk text-4xl uppercase leading-tight text-white md:text-5xl">{s.firstRun.name}</h3>
                <p className="font-condiment text-3xl text-[#FFB84D]">"the journey of a thousand miles begins with a single step."</p>
                <div className="grid grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
                    <Label>Distance</Label>
                    <p className="mt-1 font-grotesk text-3xl text-white">{(s.firstRun.distance / 1000).toFixed(2)} <span className="text-base text-white/40">km</span></p>
                  </div>
                  <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
                    <Label>Time</Label>
                    <p className="mt-1 font-grotesk text-3xl text-white">{(s.firstRun.moving_time / 60).toFixed(0)} <span className="text-base text-white/40">min</span></p>
                  </div>
                </div>
                <p className="font-mono text-xs text-white/50">
                  You didn't know it then, but you were starting something <span className="text-[#4cc9f0]">legendary</span>.
                </p>
              </div>
            </div>
          </Card>

          {/* 8 · BIGGEST MONTH — Option B (bold: lavender) */}
          <Card index={8} label="Peak month" bold="lavender">
            <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-[#4A3C7A]">Peak performance</p>
            <div className="mt-4 text-center">
              <span className="text-5xl">📅</span>
              <p className="mt-4 font-mono text-xs uppercase tracking-[0.35em] text-[#4A3C7A]">Your biggest month</p>
              <h2 className="mt-2 font-grotesk text-6xl uppercase text-[#221A3A] md:text-7xl">{s.bestMonthName}</h2>
              <p className="mt-3 font-condiment text-4xl text-[#4A3C7A]">{s.bestMonthCount} runs</p>
            </div>
          </Card>

          {/* 9 · YEAR IN PIXELS */}
          <Card index={9} label="Year in pixels" bold="sky" wide>
            <div className="flex items-end justify-between border-b border-white/[0.07] pb-4">
              <div>
                <Label>Level progress</Label>
                <h2 className="mt-1 font-grotesk text-4xl uppercase text-white">Year in pixels <span className="ml-1">👾</span></h2>
              </div>
              <div className="text-right">
                <Label>Active days</Label>
                <p className="font-grotesk text-3xl text-[#ccff00]">{runActivities.length}</p>
              </div>
            </div>
            <div className="grid flex-1 grid-cols-3 gap-2 overflow-y-auto py-4 md:grid-cols-4 lg:grid-cols-6">
              {months.map((month, mIdx) => {
                const daysInMonth = new Date(year, mIdx + 1, 0).getDate();
                const runCount = runActivities.filter((a) => new Date(a.start_date_local).getMonth() === mIdx).length;
                const hasRuns = runCount > 0;
                return (
                  <div key={month} className={`group rounded-xl border p-2 transition-colors duration-300 ${hasRuns ? "border-[#ccff00]/25 hover:border-[#ccff00]/70" : "border-white/[0.06]"} bg-white/[0.02]`}>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className={`font-grotesk text-sm uppercase ${hasRuns ? "text-[#ccff00]" : "text-white/30"}`}>{month}</span>
                      <span className="rounded bg-black/40 px-1 font-mono text-[9px] text-white/50">{runCount}</span>
                    </div>
                    <div className="grid grid-cols-7 gap-[2px]">
                      {[...Array(daysInMonth)].map((_, dIdx) => {
                        const dateStr = `${year}-${String(mIdx + 1).padStart(2, "0")}-${String(dIdx + 1).padStart(2, "0")}`;
                        const isRunDay = s.runDates.has(dateStr);
                        return (
                          <div
                            key={dIdx}
                            className={`aspect-square rounded-[2px] transition-all duration-300 ${
                              isRunDay ? "bg-[#ccff00] shadow-[0_0_4px_#ccff00]" : "bg-white/[0.06] group-hover:bg-white/10"
                            }`}
                            title={dateStr}
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mx-auto flex w-fit items-center gap-6 rounded-full border border-white/[0.07] bg-white/[0.02] px-5 py-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-white/40">
              <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-white/10" /> rest day</span>
              <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-[#ccff00]" /> run day</span>
            </div>
          </Card>

          {/* 10-12 · TOP 3 LONGEST RUNS */}
          {s.topLongestRuns.map((run: any, index: number) => {
            const accents = ["#ff4d8d", "#5b8cff", "#ff9838"];
            const medals = ["👑", "🥈", "🥉"];
            return (
              <Card key={run.id} index={10 + index} label={`Greatest runs · #${index + 1}`} bold={(["maroon", "sky", "yellow"] as const)[index]}>
                <div className="flex items-center justify-between">
                  <span className="text-5xl">{medals[index]}</span>
                  <span className="font-grotesk text-5xl text-white/10">#{index + 1}</span>
                </div>
                <div className="mt-6">
                  <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/40">
                    {new Date(run.start_date).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}
                  </p>
                  <h3 className="mt-2 line-clamp-3 font-grotesk text-3xl uppercase leading-tight text-white">"{run.name}"</h3>
                </div>
                <div className="mt-6 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-5">
                  <p className="font-grotesk text-5xl text-white">
                    {(run.distance / 1000).toFixed(1)} <span className="text-xl text-white/40">km</span>
                  </p>
                  <div className="mt-3 flex justify-between border-t border-white/[0.07] pt-3 font-mono text-xs text-white/50">
                    <span>time <span className="text-white">{(run.moving_time / 60).toFixed(0)} min</span></span>
                    <span>pace <span className="text-white">{fmtPace((run.moving_time / 60) / (run.distance / 1000))} /km</span></span>
                  </div>
                </div>
                <p className="mt-5 font-condiment text-2xl text-white/60">
                  {index === 0 ? "the absolute limit — further than ever before."
                    : index === 1 ? "so close to the top. a massive effort."
                    : "a run to remember. pure endurance."}
                </p>
              </Card>
            );
          })}

          {/* 13 · ELEVATION — Option B (bold: mint) */}
          <Card index={13} label="Vertical limit" bold="mint" fill>
            <StatBody bold="mint" eyebrow="Total elevation gain" unit="meters climbed"
              value={<><span data-count={s.elevation}>0</span><span className="text-[0.45em] text-[#0E2A22]/45">m</span></>}>
              <div className="flex items-start gap-4">
                <span className="text-4xl md:text-5xl">🧗</span>
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-[#2C5E4E]">Qutub Minar climbs</p>
                  <p className="mt-2 font-grotesk text-3xl leading-none text-[#0E2A22] md:text-4xl">
                    {(s.elevation / 73).toFixed(1)}×{" "}
                    <span className="font-condiment text-2xl text-[#2C5E4E] md:text-3xl">the tower</span>
                  </p>
                  <p className="mt-2 font-mono text-sm text-[#0E2A22]/75">
                    You gained {s.elevation.toLocaleString()} m of vertical this year.
                  </p>
                </div>
              </div>
            </StatBody>
          </Card>

          {/* 14 · BODY */}
          <Card index={14} label="The engine" bold="red">
            <Label>Your body did this</Label>
            <div className="mt-4 text-center text-6xl">🫀</div>
            <div className="mt-6 space-y-4">
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-5 text-center">
                <Label>Heart beats</Label>
                <p className="mt-1 font-grotesk text-4xl text-white">~<span data-count={s.beats}>0</span></p>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-5 text-center">
                <Label>Steps taken</Label>
                <p className="mt-1 font-grotesk text-4xl text-[#ff4d6d]">~<span data-count={s.steps}>0</span></p>
              </div>
            </div>
          </Card>

          {/* 15 · HALL OF FAME */}
          <Card index={15} label="Hall of fame" bold="maroon" wide>
            <div className="text-center">
              <h2 className="font-grotesk text-4xl uppercase text-white">Hall of Fame</h2>
              <p className="mt-1 font-mono text-xs text-white/40">every drop of sweat, every kilometer, every streak.</p>
            </div>
            <div className="grid flex-1 grid-cols-3 items-center gap-x-4 gap-y-6 py-2 md:grid-cols-5">
              {badges.map((badge) => (
                <div key={badge.id} className={`group flex flex-col items-center transition-all duration-300 ${badge.unlocked ? "" : "opacity-35 grayscale"}`}>
                  <div
                    className="relative mb-3 flex h-20 w-20 items-center justify-center rounded-2xl border border-white/[0.08] transition-transform duration-300 group-hover:scale-110 md:h-24 md:w-24"
                    style={{ background: badge.unlocked ? `radial-gradient(circle at 50% 30%, ${badge.glow}, rgba(255,255,255,0.02))` : "rgba(255,255,255,0.02)" }}
                  >
                    <badge.Icon className={`h-9 w-9 ${badge.unlocked ? badge.color : "text-white/25"}`} />
                    {!badge.unlocked && (
                      <div className="absolute -bottom-1 left-1/2 h-1 w-14 -translate-x-1/2 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full bg-white/40" style={{ width: `${Math.min(100, (badge.current / badge.required) * 100)}%` }} />
                      </div>
                    )}
                  </div>
                  <h3 className={`font-grotesk text-sm uppercase ${badge.unlocked ? "text-white" : "text-white/30"}`}>{badge.title}</h3>
                  <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-white/30">{badge.desc}</p>
                </div>
              ))}
            </div>
          </Card>

          {/* 16 · THE NUMBERS */}
          <Card index={16} label="The numbers" bold="emerald" wide>
            <div className="text-center">
              <Label>Not just kilometers. Not just calories.</Label>
              <p className="mt-4 font-grotesk text-[80px] leading-none text-white sm:text-[130px] md:text-[170px]">
                <span data-count={runActivities.length}>0</span>
              </p>
              <p className="font-condiment text-4xl text-[#FFB84D] md:text-5xl">moments you chose yourself.</p>
            </div>
            <div className="mt-8 grid grid-cols-3 gap-4">
              {[
                { v: s.totalKm.toFixed(1), l: "Kilometers", c: "var(--ink)" },
                { v: String(s.totalMinutes), l: "Minutes", c: "var(--sub)" },
                { v: "0", l: "Regrets", c: "var(--ink)" },
              ].map((tile) => (
                <div key={tile.l} className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-5 text-center transition-transform hover:-translate-y-1">
                  <p className="font-grotesk text-4xl md:text-5xl" style={{ color: tile.c }}>{tile.v}</p>
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.25em] text-white/40">{tile.l}</p>
                </div>
              ))}
            </div>
          </Card>

          {/* 17 · MOST EPIC RUN */}
          <Card index={17} label="Most epic run" accent="#FFB84D" wide className="!p-0">
            <div className="absolute inset-0">
              {s.topLongestRuns[0]?.map?.summary_polyline && (
                <div className="absolute inset-0 opacity-85 transition-opacity duration-700 hover:opacity-100">
                  <RunMapViz activity={s.topLongestRuns[0]} />
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#141317]/90 via-transparent to-[#0e0d12]" />
            </div>
            <div className="relative z-10 px-8 pt-4 md:px-10">
              <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.3em]">
                <span className="text-[#FFB84D]">/ 17</span>
                <span className="text-white/50">Most epic run · the path where you pushed your limits</span>
              </div>
            </div>
            <div className="relative z-10 mt-auto px-8 pb-8 md:px-10">
              <div className="mb-4 flex flex-wrap gap-2">
                {[
                  { l: "Activity", v: s.topLongestRuns[0]?.name || "Run", c: "text-white" },
                  { l: "Distance", v: `${(s.topLongestRuns[0]?.distance / 1000).toFixed(2)} km`, c: "text-[#4cc9f0]" },
                  { l: "Time", v: `${(s.topLongestRuns[0]?.moving_time / 60).toFixed(0)} min`, c: "text-[#ff4d8d]" },
                  { l: "Pace", v: `${fmtPace((s.topLongestRuns[0]?.moving_time / 60) / (s.topLongestRuns[0]?.distance / 1000))} /km`, c: "text-[#ccff00]" },
                  { l: "Elevation", v: `+${s.topLongestRuns[0]?.total_elevation_gain} m`, c: "text-[#c084fc]" },
                ].map((chip) => (
                  <div key={chip.l} className="min-w-[90px] flex-1 rounded-xl border border-white/10 bg-black/50 p-2.5 backdrop-blur-md">
                    <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-white/40">{chip.l}</p>
                    <p className={`truncate font-mono text-sm font-bold ${chip.c}`}>{chip.v}</p>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-3">
                <div className="rounded-full bg-[#FFB84D] p-2 text-black">
                  <MapPin className="h-5 w-5" />
                </div>
                <h2 className="font-grotesk text-3xl uppercase text-white md:text-5xl">{s.city}</h2>
                <p className="font-condiment text-3xl text-[#FFB84D]">you left your mark.</p>
              </div>
            </div>
          </Card>

          {/* 18 · CLUB */}
          <Card index={18} label="The family" bold="navy">
            {clubs.length > 0 ? (
              <div className="text-center">
                <Crown className="mx-auto h-12 w-12 text-[#FFB84D]" />
                <p className="mt-4 font-mono text-xs uppercase tracking-[0.35em] text-white/40">The family you found</p>
                <h2 className="mt-3 font-grotesk text-4xl uppercase text-white">'{clubs[0].name}'</h2>
                <p className="mt-4 font-mono text-sm text-white/60">They saw you grind. They witnessed the journey.</p>
                <p className="mt-6 font-condiment text-4xl text-[#c084fc]">you're family.</p>
              </div>
            ) : (
              <div className="text-center">
                <p className="font-mono text-xs uppercase tracking-[0.35em] text-white/40">No family yet</p>
                <h2 className="mt-3 font-grotesk text-4xl uppercase text-white">Running alone is cool.</h2>
                <p className="mt-2 font-mono text-sm text-white/60">But running with us is better.</p>
                <Link to="/" className="mt-6 inline-block rounded-full border border-[#FFB84D]/50 px-6 py-2 font-mono text-xs uppercase tracking-[0.25em] text-[#FFB84D] transition-colors hover:bg-[#FFB84D] hover:text-black">
                  Join ours
                </Link>
              </div>
            )}
          </Card>

          {/* 19 · ANIMAL PERSONALITY */}
          <Card index={19} label="Running soul" bold="sky" wide>
            <div className="grid flex-1 grid-cols-1 items-center gap-8 md:grid-cols-2">
              <div className="relative mx-auto max-w-[260px]">
                <div className="absolute inset-0 rounded-full bg-[#FFB84D]/10 blur-[70px]" />
                <img
                  src={s.animal.image}
                  alt={s.animal.animal}
                  className="relative w-full object-contain drop-shadow-2xl transition-transform duration-700 hover:scale-105"
                  onError={(e) => {
                    e.currentTarget.src = `https://placehold.co/800x800/1a1a1a/ffffff/png?text=${s.animal.animal.replace(/ /g, "+")}`;
                  }}
                />
              </div>
              <div className="space-y-5">
                <div>
                  <Label>Rare species detected</Label>
                  <h3 className="mt-1 font-grotesk text-5xl uppercase leading-none text-white">{s.animal.name}</h3>
                  <p className="mt-2 font-condiment text-2xl text-[#FFB84D]">"{s.animal.desc}"</p>
                </div>
                <div className="space-y-3 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.25em] text-white/50">
                    Habitat: <span className="text-white">{animalStats.habitat}</span>
                  </div>
                  {[
                    { label: "Speed", val: animalStats.speed, col: "#4cc9f0" },
                    { label: "Stamina", val: animalStats.stamina, col: "#f5c518" },
                    { label: "Spirit", val: animalStats.spirit, col: "#ff4d8d" },
                  ].map((b) => (
                    <div key={b.label} className="space-y-1">
                      <div className="flex justify-between font-mono text-[10px] uppercase tracking-widest text-white/50">
                        <span>{b.label}</span><span>{b.val}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-white/[0.07]">
                        <div className="h-full rounded-full" data-grow={b.val} style={{ width: `${b.val}%`, background: b.col, boxShadow: `0 0 8px ${b.col}66` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {[
                { icon: "🦅", name: "FALCON", req: "< 4:30/km" },
                { icon: "🐆", name: "CHEETAH", req: "< 5:30/km" },
                { icon: "🐺", name: "WOLF", req: "< 6:30/km" },
                { icon: "🐕", name: "DOG", req: "< 7:30/km" },
                { icon: "🐢", name: "TURTLE", req: "Any pace" },
              ].map((tier) => (
                <div key={tier.name} className={`rounded-xl border p-2 text-center transition-all ${
                  s.animal.animal.toUpperCase().includes(tier.name)
                    ? "border-black/40 bg-black/[0.07]"
                    : "border-white/[0.06] bg-white/[0.02] opacity-40 hover:opacity-80"
                }`}>
                  <div className="text-xl">{tier.icon}</div>
                  <h4 className="font-grotesk text-xs uppercase text-white/80">{tier.name}</h4>
                  <p className="font-mono text-[8px] uppercase text-white/40">{tier.req}</p>
                </div>
              ))}
            </div>
          </Card>

          {/* 20 · FINALE — Option B (bold: lavender) + OOB mascot breakout */}
          <Card index={20} label="The finale" bold="lavender" wide className="!overflow-visible">
            <div className="relative grid flex-1 grid-cols-1 items-center gap-6 md:grid-cols-[1.05fr_1fr]">
              <div className="relative z-10 text-left">
                <p className="font-mono text-xs uppercase tracking-[0.35em] text-[#4A3C7A]">2025 was just the beginning</p>
                <h2 className="mt-4 font-grotesk text-7xl uppercase leading-[0.9] text-[#221A3A] sm:text-8xl md:text-8xl">2026?</h2>
                <p className="mt-2 font-condiment text-5xl text-[#4A3C7A] md:text-6xl">that's your year.</p>
                <p className="mt-6 font-mono text-xs uppercase tracking-[0.3em] text-[#221A3A]/60">See you on the road, champion.</p>
                <div className="mt-10 flex flex-wrap items-center gap-4">
                  <Link
                    to="/cards"
                    className="rounded-full bg-[#221A3A] px-8 py-3 font-mono text-xs uppercase tracking-[0.25em] text-[#D6CCF5] transition-transform hover:scale-105 active:scale-95"
                  >
                    Checkout your card →
                  </Link>
                  <button
                    onClick={() => goTo(0)}
                    className="flex items-center gap-2 rounded-full border border-[#221A3A]/25 px-6 py-3 font-mono text-xs uppercase tracking-[0.25em] text-[#221A3A]/70 transition-colors hover:border-[#221A3A] hover:text-[#221A3A]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Replay
                  </button>
                </div>
              </div>
              <div className="relative min-h-[240px] md:min-h-[400px]">
                <div className="absolute left-1/2 top-1/2 h-[70%] w-[70%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#FFB84D]/25 blur-[70px]" />
                <img
                  src="/oob-mascot-runner.png"
                  alt="Runner mascot charging into the new year"
                  loading="lazy"
                  className="absolute -top-32 right-[-4rem] z-10 w-[560px] max-w-none rotate-2 select-none md:-top-40 md:w-[680px]"
                  style={{ ...OOB_FEATHER, filter: OOB_SHADOW }}
                />
              </div>
            </div>
          </Card>

        </div>
      </div>

      {/* bottom nav */}
      <footer className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between px-6 py-4 md:px-10">
        <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/35">
          {String(active + 1).padStart(2, "0")} / {String(cardCount).padStart(2, "0")} · ← → keys
        </p>
        <div className="flex gap-3">
          <button
            onClick={() => goTo(active - 1)}
            disabled={active === 0}
            aria-label="Previous card"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-[#141317]/80 backdrop-blur transition-all hover:border-[#FFB84D] hover:text-[#FFB84D] disabled:opacity-25"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => goTo(active + 1)}
            disabled={active === cardCount - 1}
            aria-label="Next card"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-[#141317]/80 backdrop-blur transition-all hover:border-[#FFB84D] hover:text-[#FFB84D] disabled:opacity-25"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </footer>
    </main>
  );
};

export default Wrap;
