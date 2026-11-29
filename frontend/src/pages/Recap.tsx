import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { gsap, useGSAP, ScrollTrigger } from "@/lib/gsap";
import { getAthleteProfile, getActivitiesByRange } from "@/services/stravaAPI";
import { syncMonthlyStat } from "@/services/circlesAPI";
import StandingTeaser from "@/components/StandingTeaser";
import { isMockMode, getMockProfile, getMockActivities } from "@/utils/mockData";
import { isDumpMode, getDumpData } from "@/services/dumpAPI";
import {
  computePeriodStats, filterByMonth, latestActiveMonth, monthBounds,
  monthLabel, shiftMonth, toMonthKey,
} from "@/utils/periodStats";
import { assignAnimal } from "@/utils/animalPersonality";
import { Card, StatBody, Script, pickDistanceAnalogy, fmtPace, ChinaLeaves } from "@/components/wrapCards";
import Starfield from "@/components/Starfield";
import { isRunActivity } from "@/utils/activityTypes";

/**
 * The month as a strip of days: lit for every day you ran. Real data in the
 * intro card's lower half (it used to be empty space above a scroll cue).
 */
const MonthDays = ({ monthKey, activities }: { monthKey: string; activities: any[] }) => {
  const [y, m] = monthKey.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const today = new Date();
  const isCurrent = today.getFullYear() === y && today.getMonth() + 1 === m;
  const ran = new Set(
    activities.filter(isRunActivity).map((a) => new Date(a.start_date_local || a.start_date).getDate()),
  );
  return (
    <div>
      <div className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-1.5">
        {Array.from({ length: days }, (_, i) => {
          const d = i + 1;
          const future = isCurrent && d > today.getDate();
          return (
            <span
              key={d}
              title={`${d} ${ran.has(d) ? "· ran" : ""}`}
              className={`aspect-square rounded-[3px] ${ran.has(d) ? "bg-[#FFB84D]" : future ? "bg-white/[0.04]" : "bg-white/[0.12]"}`}
            />
          );
        })}
      </div>
      <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.3em] text-white/45">
        <span className="text-[#FFB84D]">{ran.size}</span> of {isCurrent ? today.getDate() : days} days out
      </p>
    </div>
  );
};

// ---------- counters (lightweight, IO-driven — fires as cards slide into view) ----------

const CountUp = ({ end, decimals = 0, suffix = "" }: {
  end: number; decimals?: number; suffix?: string;
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  const [val, setVal] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setVal(end);
      return;
    }
    let raf = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        const t0 = performance.now();
        const dur = 1600;
        const tick = (t: number) => {
          const p = Math.min(1, (t - t0) / dur);
          const eased = 1 - Math.pow(1 - p, 4);
          setVal(end * eased);
          if (p < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [end]);
  return (
    <span ref={ref}>
      {val.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}
    </span>
  );
};

// ---------- data ----------

type Source = "dump" | "mock" | "strava";

const useRecapData = (monthKey: string) => {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [monthActivities, setMonthActivities] = useState<any[]>([]);
  const [allActivities, setAllActivities] = useState<any[] | null>(null);
  const [source, setSource] = useState<Source>("strava");
  const [resolvedMonth, setResolvedMonth] = useState(monthKey);
  const [profileName, setProfileName] = useState("ATHLETE");
  // Circles sync state — visible so a failed sync can never be a mystery.
  const [syncState, setSyncState] = useState<"idle" | "ok" | "fail">("idle");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setSyncState("idle");
      // Read-only dev sources first — never touch Strava in dump/mock mode.
      if (isDumpMode()) {
        const dump = await getDumpData();
        if (cancelled) return;
        if (dump) {
          setSource("dump");
          setProfile(dump.profile);
          setProfileName(dump.profile?.firstname ? String(dump.profile.firstname).toUpperCase() : "ATHLETE");
          setAllActivities(dump.activities);
          const target = monthKey === "__latest"
            ? latestActiveMonth(dump.activities) ?? toMonthKey(new Date())
            : monthKey;
          setResolvedMonth(target);
          setMonthActivities(filterByMonth(dump.activities, target));
        }
        setLoading(false);
        return;
      }
      if (isMockMode()) {
        const acts = getMockActivities();
        if (cancelled) return;
        setSource("mock");
        setProfile(getMockProfile());
        setProfileName("AYUSHMAAN");
        setAllActivities(acts);
        const target = monthKey === "__latest"
          ? latestActiveMonth(acts) ?? toMonthKey(new Date())
          : monthKey;
        setResolvedMonth(target);
        setMonthActivities(filterByMonth(acts, target));
        setLoading(false);
        return;
      }
      // Live: one small range fetch per month — rate-limit friendly.
      setSource("strava");
      const target = monthKey === "__latest" ? toMonthKey(new Date()) : monthKey;
      setResolvedMonth(target);
      const prof = await getAthleteProfile();
      if (cancelled) return;
      if (!prof) {
        setLoading(false);
        return;
      }
      setProfile(prof);
      setProfileName(prof?.firstname ? String(prof.firstname).toUpperCase() : "ATHLETE");
      const { after, before } = monthBounds(target);
      const acts = (await getActivitiesByRange(after, before)) || [];
      if (cancelled) return;
      setMonthActivities(acts);
      // Keystone: cache this month's aggregate for Circles leaderboards.
      // Real login only — dump/mock modes never write (read-only by design).
      const ps = computePeriodStats(acts);
      if (ps) {
        syncMonthlyStat({
          month: target,
          distanceKm: +ps.totalKm.toFixed(1),
          runs: ps.count,
          timeMin: ps.totalMinutes,
          elevationM: ps.elevation,
          activeDays: ps.activeDays,
          streak: ps.streak,
        }).then((ok) => {
          if (!cancelled) setSyncState(ok ? "ok" : "fail");
        });
      }
      setLoading(false);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [monthKey]);

  return { loading, profile, profileName, monthActivities, allActivities, source, resolvedMonth, syncState };
};

// ---------- page ----------

const Recap = () => {
  const params = useParams();
  const navigate = useNavigate();
  // No param → resolve after load (latest active month in dump/mock, current month live).
  const monthParam = params.month ?? "__latest";
  const { loading, profileName, monthActivities, allActivities, source, resolvedMonth, syncState } =
    useRecapData(monthParam);

  const stats = useMemo(
    () => computePeriodStats(monthActivities),
    [monthActivities]
  );

  // "vs last month" delta — free when we already hold surrounding data (dump/mock).
  const prevDeltaKm = useMemo(() => {
    if (!allActivities || !stats) return null;
    const prev = shiftMonth(resolvedMonth, -1);
    const prevStats = computePeriodStats(filterByMonth(allActivities, prev));
    if (!prevStats) return null;
    return stats.totalKm - prevStats.totalKm;
  }, [allActivities, resolvedMonth, stats]);

  useEffect(() => {
    if (monthParam !== "__latest" || loading) return;
    if (resolvedMonth !== "__latest") {
      navigate(`/recap/${resolvedMonth}`, { replace: true });
    }
  }, [monthParam, resolvedMonth, loading, navigate]);

  const monthKey = resolvedMonth === "__latest" ? toMonthKey(new Date()) : resolvedMonth;
  const prevKey = shiftMonth(monthKey, -1);
  const nextKey = shiftMonth(monthKey, 1);
  const [y, m] = monthKey.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const monthShort = new Date(y, m - 1, 1).toLocaleString("en-US", { month: "short" }).toUpperCase();

  const animal = useMemo(() => {
    if (!stats || stats.avgPace == null) return null;
    return assignAnimal(stats.avgPace, stats.totalKm / (daysInMonth / 7));
  }, [stats, daysInMonth]);

  // ----- horizontal deck (same mechanism as the yearly /wrap deck) -----
  const rootRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const snapPointsRef = useRef<number[]>([]);
  const [active, setActive] = useState(0);
  // 4 fixed cards (intro, distance, time, consistency) + optionals + finale
  const deckLen = stats
    ? 5 + (stats.fastest ? 1 : 0) + (animal ? 1 : 0)
    : 0;

  const goTo = (i: number) => {
    const st = ScrollTrigger.getAll().find((t) => t.vars?.id === "recapPin");
    if (!st || deckLen < 2) return;
    const clamped = Math.max(0, Math.min(deckLen - 1, i));
    const p = snapPointsRef.current[clamped] ?? clamped / (deckLen - 1);
    window.scrollTo({ top: st.start + p * (st.end - st.start), behavior: "smooth" });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goTo(active + 1);
      if (e.key === "ArrowLeft") goTo(active - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, deckLen]);

  // fresh month → start from the intro card
  useEffect(() => {
    setActive(0);
  }, [monthParam]);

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
        const span = () => Math.max(1, last() - first());

        const computeSnapPoints = () => {
          const f = first();
          const sp = span();
          snapPointsRef.current = cards.map((c) => (centerOf(c) - f) / sp);
        };
        computeSnapPoints();

        const tween = gsap.fromTo(
          track,
          { x: () => vw() / 2 - first() },
          {
            x: () => vw() / 2 - last(),
            ease: "none",
            scrollTrigger: {
              id: "recapPin",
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

        gsap.utils.toArray<HTMLElement>("[data-rise]").forEach((el, i) => {
          gsap.fromTo(
            el,
            { scaleY: 0 },
            {
              scaleY: 1,
              transformOrigin: "bottom",
              duration: 0.9,
              ease: "power3.out",
              delay: (i % 5) * 0.08,
              scrollTrigger: { trigger: el, containerAnimation: tween, start: "left 95%", once: true },
            }
          );
        });
      });

      return () => mm.revert();
    },
    { scope: rootRef, dependencies: [loading, stats] }
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0e0d12]">
        <div className="text-center">
          <p className="font-mono text-xs uppercase tracking-[0.4em] text-white/40">/ loading</p>
          <p className="mt-3 font-grotesk text-4xl uppercase text-white">
            Your month, <Script className="text-5xl">developing</Script>
          </p>
        </div>
      </div>
    );
  }

  return (
    <main ref={rootRef} className="relative h-screen w-full overflow-hidden bg-[#05040a] text-white">
      <Starfield className="pointer-events-none absolute inset-0 h-full w-full" density={2.4} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(142,123,232,0.12),transparent_60%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_50%_40%_at_85%_110%,rgba(255,184,77,0.08),transparent_60%)]" />

      {/* top bar */}
      <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-5 py-4 md:px-10">
        <div className="flex items-center gap-4">
          <Link
            to="/dashboard"
            className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.3em] text-white/60 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Hub
          </Link>
          <span className="hidden font-mono text-[11px] uppercase tracking-[0.3em] text-[#FFB84D] sm:block">
            / {monthLabel(monthKey)}{source !== "strava" ? ` · ${source}` : ""}
          </span>
        </div>
        <div className="flex items-center gap-3">
          {/* card progress dots — same as the yearly deck */}
          <nav className="hidden items-center gap-2 md:flex">
            {Array.from({ length: deckLen }).map((_, i) => (
              <button
                key={i}
                onClick={() => goTo(i)}
                aria-label={`Go to card ${i + 1}`}
                className={`h-1 rounded-full transition-[width,background-color] duration-300 ${
                  i === active ? "w-7 bg-[#FFB84D]" : "w-1 bg-white/20 hover:bg-white/50"
                }`}
              />
            ))}
          </nav>
          <nav className="flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.25em] md:gap-2 md:text-xs">
            <Link
              to={`/recap/${prevKey}`}
              aria-label="Previous month"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/70 backdrop-blur transition hover:border-[#FFB84D] hover:text-[#FFB84D] active:scale-[0.97]"
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <span className="min-w-[7rem] text-center text-[#FFB84D] md:hidden">{monthLabel(monthKey)}</span>
            <Link
              to={`/recap/${nextKey}`}
              aria-label="Next month"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/70 backdrop-blur transition hover:border-[#FFB84D] hover:text-[#FFB84D] active:scale-[0.97]"
            >
              <ChevronRight className="h-4 w-4" />
            </Link>
          </nav>
        </div>
      </header>

      {!stats ? (
        <div className="flex h-full items-center justify-center px-6">
          <div className="w-[min(88vw,470px)] rounded-[24px] border border-white/[0.07] bg-[#141317] p-8 text-center md:p-10">
            <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-white/40">
              {monthLabel(monthKey)}
            </p>
            <p className="mt-4 font-grotesk text-5xl uppercase leading-none">Rest month?</p>
            <p className="mt-3 font-condiment text-3xl text-[#FFB84D]">no runs on record.</p>
            <p className="mt-5 font-mono text-sm leading-relaxed text-white/55">
              Log a run on Strava and it will show up here — or hop to a month with miles.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                to={`/recap/${prevKey}`}
                className="rounded-full bg-[#FFB84D] px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-black transition-transform hover:scale-105 active:scale-[0.97]"
              >
                ← {monthLabel(prevKey).split(" ")[0]}
              </Link>
              <Link
                to="/dashboard"
                className="rounded-full border border-white/15 px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-white/70 transition hover:border-white/40 hover:text-white active:scale-[0.97]"
              >
                Hub
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex h-full items-center overflow-hidden">
          <div ref={trackRef} className="flex items-center gap-[6vw] px-[14vw] will-change-transform">

            {/* 1 · INTRO — compact */}
            <Card index={1} label={`${monthShort} · intro`} bold="navy" className="w-[min(92vw,600px)] md:!h-[min(74vh,540px)]">
                  <div className="relative">
                    <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-white/50">
                      {monthLabel(monthKey)}
                    </p>
                    <h1 className="mt-2 font-grotesk text-5xl uppercase leading-[0.95] text-white md:text-6xl">
                      {profileName}
                    </h1>
                    <p className="mt-3 font-condiment text-3xl text-[#FFB84D] md:text-4xl">
                      thirty days of showing up.
                    </p>
                    <div className="mt-7 flex gap-8 font-grotesk text-xl uppercase text-white/80">
                      <div>
                        <p className="text-4xl text-white">
                          <CountUp end={stats.count} />
                        </p>
                        <p className="mt-1 font-mono text-[10px] tracking-[0.3em] text-white/40">runs</p>
                      </div>
                      <div>
                        <p className="text-4xl text-white">
                          <CountUp end={stats.totalKm} decimals={1} />
                        </p>
                        <p className="mt-1 font-mono text-[10px] tracking-[0.3em] text-white/40">km</p>
                      </div>
                      <div>
                        <p className="text-4xl text-[#FFB84D]">
                          <CountUp end={stats.streak} />
                        </p>
                        <p className="mt-1 font-mono text-[10px] tracking-[0.3em] text-white/40">day streak</p>
                      </div>
                    </div>
                    {prevDeltaKm != null && (
                      <p className="mt-5 font-mono text-xs uppercase tracking-[0.2em] text-white/50">
                        {prevDeltaKm >= 0 ? "▲" : "▼"}{" "}
                        <span className={prevDeltaKm >= 0 ? "text-emerald-300" : "text-rose-300"}>
                          {Math.abs(prevDeltaKm).toFixed(1)} km
                        </span>{" "}
                        vs last month
                      </p>
                    )}
                    {source === "strava" && syncState !== "idle" && (
                      <p
                        className={`mt-3 font-mono text-[11px] uppercase tracking-[0.2em] ${
                          syncState === "ok" ? "text-emerald-300/80" : "text-rose-300/90"
                        }`}
                      >
                        {syncState === "ok"
                          ? "✓ synced to your circles"
                          : "⚠ circles sync failed — reload to retry"}
                      </p>
                    )}
                  </div>
                  {/* the month at a glance; the page-level hint below is the one scroll cue */}
                  <div className="mt-auto pt-7">
                    <MonthDays monthKey={monthKey} activities={monthActivities} />
                  </div>
            </Card>

            {/* 2 · DISTANCE — Great Wall scene: parchment, vermillion, red sun, falling maples */}
            <Card
              index={2}
              label="Distance"
              bold="china"
              fill
              bgImage="/great-wall.webp"
              bgOpacity={0.45}
              washOpacity={0.45}
              className="w-[min(92vw,620px)]"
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
                  <StatBody
                    bold="china"
                    eyebrow="Distance this month"
                    unit="kilometers"
                    value={<CountUp end={stats.totalKm} decimals={1} />}
                  >
                    {(() => {
                      const a = pickDistanceAnalogy(stats.totalKm);
                      const done = a.times >= 1;
                      return (
                        <div>
                          <div className="flex items-start gap-4">
                            <span className="text-4xl md:text-5xl">{a.emoji}</span>
                            <div className="min-w-0">
                              <p className="font-mono text-xs uppercase tracking-[0.3em] text-[#9C5A24]">{a.label}</p>
                              <p className="mt-2 font-grotesk text-5xl leading-[0.9] tracking-tight text-[#5B1A0E] md:text-6xl">
                                {done ? `${a.times.toFixed(1)}×` : `${a.pct.toFixed(0)}%`}{" "}
                                <span className="font-condiment text-3xl font-normal text-[#9C5A24] md:text-4xl">
                                  {done ? "smashed" : "there"}
                                </span>
                              </p>
                              <p className="mt-3 font-mono text-sm leading-relaxed text-[#5B1A0E]/75">
                                {stats.totalKm.toFixed(1)} km · {a.blurb}
                              </p>
                            </div>
                          </div>
                          <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-black/10">
                            <div
                              className="h-full rounded-full bg-[#5B1A0E]"
                              style={{ width: `${Math.min(100, a.pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </StatBody>
            </Card>

            {/* 3 · TIME — dream scene: the poster glowing through, cream ink */}
            <Card
              index={3}
              label="Time on feet"
              bold="dream"
              bgImage="https://image.tmdb.org/t/p/w780/9gk7adHYeDvHkCSEqAvQNLV5Uge.jpg"
              bgOpacity={0.5}
              washOpacity={0.35}
              className="w-[min(92vw,620px)]"
            >
                  {/* soft city-glow above, deep-blue fade below */}
                  <div className="pointer-events-none absolute inset-0 overflow-hidden">
                    <div
                      className="absolute left-[10%] top-[2%] h-32 w-32 rounded-full"
                      style={{ background: "radial-gradient(circle, #7BA8E8 0%, #7BA8E8 32%, rgba(123,168,232,0.3) 52%, transparent 70%)", opacity: 0.35, filter: "blur(2px)" }}
                    />
                    <div className="absolute inset-x-0 bottom-0 h-1/3" style={{ background: "linear-gradient(to top, rgba(11,16,32,0.75), transparent)" }} />
                  </div>
                  <p className="relative z-10 font-mono text-sm font-bold uppercase tracking-[0.3em] text-[#E8F0FF]" style={{ textShadow: "0 1px 2px rgba(0,0,0,0.45)" }}>
                    Time on feet
                  </p>
                  <div className="relative z-10 mt-3 text-center">
                    <div className="flex items-baseline justify-center gap-2">
                      <p className="font-grotesk text-[100px] leading-none text-[#E8F0FF] md:text-[120px]">
                        <CountUp end={Math.floor(stats.totalMinutes / 60)} />
                      </p>
                      <span className="font-mono text-xl text-[#E8F0FF]/40">h</span>
                      <p className="font-grotesk text-[100px] leading-none text-[#E8F0FF] md:text-[120px]">
                        {stats.totalMinutes % 60}
                      </p>
                      <span className="font-mono text-xl text-[#E8F0FF]/40">m</span>
                    </div>
                    <p className="font-condiment text-4xl text-[#7BA8E8]">pure grind</p>
                  </div>
                  <div className="relative z-10 mt-8 rounded-2xl border p-5 backdrop-blur-[1px]" style={{ background: "var(--panel)", borderColor: "var(--panel-brd)" }}>
                    <div className="flex items-center gap-4">
                      <div className="h-20 w-14 shrink-0 overflow-hidden rounded-md border border-white/10 shadow-md">
                        <img
                          src="https://image.tmdb.org/t/p/w500/9gk7adHYeDvHkCSEqAvQNLV5Uge.jpg"
                          alt="Inception movie poster"
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.3em] text-[#7BA8E8]">
                          The Inception index
                        </p>
                        <p className="mt-1 font-grotesk text-5xl leading-[0.9] tracking-tight text-[#E8F0FF] md:text-6xl">
                          {(stats.totalMinutes / 148).toFixed(1)}×{" "}
                          <span className="font-condiment text-3xl font-normal text-[#7BA8E8] md:text-4xl">
                            dream runs
                          </span>
                        </p>
                      </div>
                    </div>
                    <p className="mt-3 font-mono text-xs italic leading-relaxed text-[#E8F0FF]/60">
                      {stats.calories.toLocaleString()} calories torched this month.
                    </p>
                  </div>
            </Card>

            {/* 4 · CONSISTENCY — weekly rhythm: one bar per week scaled to km,
                active-day beads under each bar, this week glowing amber */}
            <Card index={4} label="Consistency" bold="navy" className="w-[min(92vw,620px)] md:!h-[min(74vh,540px)]">
              {(() => {
                const weeks = [0, 1, 2, 3, 4].map((w) => {
                  const wk = stats.runs.filter((a) => {
                    const d = new Date(a.start_date_local || a.start_date);
                    return Math.ceil(d.getDate() / 7) === w + 1;
                  });
                  return {
                    km: wk.reduce((s, a) => s + (a.distance || 0), 0) / 1000,
                    days: new Set(wk.map((a) => new Date(a.start_date_local || a.start_date).getDate())).size,
                  };
                });
                const maxKm = Math.max(...weeks.map((w) => w.km), 1);
                const nowWeek =
                  monthKey === toMonthKey(new Date()) ? Math.ceil(new Date().getDate() / 7) : 0;
                return (
                  <div className="flex flex-1 flex-col justify-center">
                    <div className="flex items-start justify-between text-center sm:text-left">
                      <div>
                        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.35em] text-white/50">
                          The rhythm of {monthShort}
                        </p>
                        <h2 className="mt-1 font-grotesk text-3xl uppercase leading-none text-white md:text-4xl">
                          Week by week <span className="ml-1">📈</span>
                        </h2>
                        <p className="mt-1.5 font-mono text-xs text-white/50">
                          {stats.count} runs · {stats.activeDays} active days · best streak {stats.streak}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/50">
                          Day streak
                        </p>
                        <p className="mt-1 flex items-center justify-end gap-1.5 font-grotesk text-4xl leading-none text-[#FFB84D] md:text-5xl">
                          <CountUp end={stats.streak} />
                        </p>
                      </div>
                    </div>
                    <div className="mt-6 flex items-end justify-center gap-3 sm:gap-5">
                      {weeks.map((w, wIdx) => {
                        const isNow = wIdx + 1 === nowWeek;
                        return (
                          <div key={wIdx} className="flex w-12 flex-col items-center gap-2 sm:w-14">
                            <span className="font-mono text-[10px] text-white/55">
                              {w.km > 0 ? w.km.toFixed(1) : "–"}
                            </span>
                            <div className="flex h-40 w-full items-end justify-center sm:h-44">
                              <div
                                data-rise
                                className={`w-full max-w-[34px] rounded-t-xl ${
                                  isNow
                                    ? "bg-gradient-to-t from-[#FFB84D]/25 to-[#FFB84D] shadow-[0_0_18px_rgba(255,184,77,0.35)]"
                                    : "border border-white/10 bg-gradient-to-t from-white/[0.06] to-white/30"
                                }`}
                                style={{ height: `${Math.max(w.km > 0 ? 6 : 2, (w.km / maxKm) * 100)}%` }}
                              />
                            </div>
                            <div className="flex h-2 flex-wrap items-center justify-center gap-[3px]">
                              {Array.from({ length: w.days }, (_, d) => (
                                <span key={d} className={`h-1.5 w-1.5 rounded-full ${isNow ? "bg-[#FFB84D]" : "bg-[#ccff00]"}`} />
                              ))}
                            </div>
                            <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-white/35">
                              wk {wIdx + 1}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </Card>

            {/* 5 · FASTEST — savanna scene: cheetah sprint, dusk palette */}
            {stats.fastest && (
              <Card
                index={5}
                label="Fastest run"
                bold="savanna"
                bgImage="/Cheetah-Sprint.webp"
                bgOpacity={0.55}
                washOpacity={0.35}
                className="w-[min(92vw,620px)]"
              >
                    <div className="pointer-events-none absolute inset-0 overflow-hidden">
                      {/* low golden-hour glow, left of the sprint */}
                      <div
                        className="absolute left-[4%] bottom-[10%] h-28 w-28 rounded-full"
                        style={{ background: "radial-gradient(circle, #E8825A 0%, #E8825A 30%, rgba(232,130,90,0.3) 52%, transparent 70%)", opacity: 0.4, filter: "blur(2px)" }}
                      />
                      {/* dusk fade into the warm near-black */}
                      <div className="absolute inset-x-0 bottom-0 h-1/3" style={{ background: "linear-gradient(to top, rgba(31,21,10,0.7), transparent)" }} />
                    </div>
                    <p className="relative z-10 font-mono text-[11px] uppercase tracking-[0.35em] text-white/60">Fastest pace · {monthShort}</p>
                    <div className="relative z-10 mt-3 text-center">
                      <p className="font-grotesk text-[64px] leading-none text-[#FFEBCF] sm:text-[100px]">
                        {fmtPace((stats.fastest.moving_time / 60) / (stats.fastest.distance / 1000))}
                      </p>
                      <p className="font-condiment text-4xl text-[#E8825A]">min/km</p>
                    </div>
                    <div className="relative z-10 mt-8 rounded-2xl border p-5" style={{ background: "var(--panel)", borderColor: "var(--panel-brd)" }}>
                      <p className="font-mono text-sm text-[#FFEBCF]/70">
                        <span className="block font-mono text-[10px] uppercase tracking-[0.25em] text-[#E8825A]">
                          The predator index
                        </span>
                        At{" "}
                        <span className="text-[#FFEBCF]">
                          {(stats.fastest.average_speed * 3.6).toFixed(1)} km/h
                        </span>{" "}
                        even the cheetah takes notes.
                      </p>
                    </div>
              </Card>
            )}

            {/* 6 · RUNNING SOUL — rainy jungle, one verdict: sticker + name */}
            {animal && (
              <Card
                index={6}
                label="Running soul"
                bold="jungle"
                bgImage="/Rainy-Jungle.webp"
                bgOpacity={0.65}
                washOpacity={0.4}
                className="w-[min(92vw,520px)]"
              >
                    <div className="flex flex-1 flex-col items-center justify-center text-center">
                      <div className="relative">
                        <div className="absolute inset-0 rounded-full bg-[#7FB069]/15 blur-[50px]" />
                        <img
                          src={animal.image}
                          alt={animal.animal}
                          className="relative h-40 object-contain drop-shadow-2xl transition-transform duration-700 hover:scale-105"
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.src = `https://placehold.co/600x600/1a1a1a/ffffff/png?text=${animal.animal.replace(/ /g, "+")}`;
                          }}
                        />
                      </div>
                      <p className="mt-9 font-mono text-[11px] uppercase tracking-[0.3em] text-white/60">
                        According to your performance, you are
                      </p>
                      <h3 className="mt-3 font-grotesk text-4xl uppercase leading-none text-white md:text-5xl">
                        {animal.name}
                      </h3>
                      <p className="mt-4 font-condiment text-2xl text-[#7FB069]">"{animal.desc}"</p>
                      <p className="mt-4 font-mono text-xs text-white/45">
                        {(stats.totalKm / (daysInMonth / 7)).toFixed(1)} km/week ·{" "}
                        {stats.avgPace != null ? `${fmtPace(stats.avgPace)} /km` : "easy miles"}
                      </p>
                    </div>
              </Card>
            )}

            {/* 7 · FINALE — compact */}
            <Card index={7} label="The finale" bold="emerald" className="w-[min(92vw,620px)] md:!h-[min(74vh,540px)]">
                  <div className="relative flex-1 text-center">
                    <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-white/60">
                      {monthLabel(monthKey)} · in the books
                    </p>
                    <h2 className="mt-3 font-grotesk text-6xl uppercase leading-none text-white md:text-7xl">
                      {stats.totalKm.toFixed(0)} km
                    </h2>
                    <p className="mt-2 font-condiment text-3xl text-[#FFB84D] md:text-4xl">
                      {stats.count} runs. {stats.activeDays} days out. zero regrets.
                    </p>
                    <StandingTeaser month={monthKey} />
                    <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                      <Link
                        to={`/cards/monthly/${monthKey}`}
                        className="rounded-full bg-white px-7 py-2.5 font-mono text-[11px] uppercase tracking-[0.25em] text-black transition-transform hover:scale-105 active:scale-95"
                      >
                        Get your card →
                      </Link>
                      <Link
                        to={`/recap/${prevKey}`}
                        className="flex items-center gap-2 rounded-full border border-white/25 px-5 py-2.5 font-mono text-[11px] uppercase tracking-[0.25em] text-white/70 transition hover:border-white hover:text-white active:scale-[0.97]"
                      >
                        ← {prevKey.slice(0, 7)}
                      </Link>
                    </div>
                  </div>
            </Card>

          </div>
        </div>
      )}

      {/* bottom hint */}
      <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-center justify-center px-6 py-4">
        <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.3em] text-white/35">
          scroll <ArrowRight className="h-3.5 w-3.5 animate-pulse" />
        </p>
      </footer>
    </main>
  );
};

export default Recap;
