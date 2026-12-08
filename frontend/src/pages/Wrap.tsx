import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  MapPin, Globe, Rocket, Flame, Zap, Trophy, Crown, Star, Medal, Move, Play, LocateFixed, X, ZoomIn, ZoomOut, Coffee,
} from "lucide-react";
import { gsap } from "@/lib/gsap";
import { openTipJar } from "@/components/TipJar";
import { currentWrapYear } from "@/utils/wrapYear";
import { useWrapData, useWrapStats } from "@/hooks/useWrapData";
import { isRunActivity } from "@/utils/activityTypes";
import { Card, StatBody, Label, pickDistanceAnalogy, fmtPace, ChinaLeaves, OOB_FEATHER, OOB_SHADOW } from "@/components/wrapCards";
import Cards from "@/pages/Cards";
import Starfield from "@/components/Starfield";
import maskImage from "@/assets/paoel.jpg";

// The Great Wall backdrop — your shot in frontend/public/great-wall.webp.
// Landscape 1524×1032; if any future swap frames differently, tweak bgOpacity
// or the card's bg position via `backgroundPosition` in Card's bgImage layer.
const GREAT_WALL_BG = "/great-wall.webp";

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

// Jugnoo for the misty-valley numbers card — tiny warm lys rising through the
// fog, opposite read to the falling leaves/snow; every 3rd one blurred for
// depth so the copy keeps priority.
const FIREFLY_COLORS = ["#fde68a", "#e8f5a3", "#fcd34d"];
const Fireflies = () => {
  const flies = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        left: (i * 83.1) % 100,
        delay: -(Math.random() * 18),
        dur: 13 + Math.random() * 8,
        glowdur: 2 + Math.random() * 2.5,
        size: Math.round(3 + Math.random() * 4),
        soft: i % 3 === 0,
        color: FIREFLY_COLORS[i % FIREFLY_COLORS.length],
      })),
    []
  );
  return (
    <>
      {flies.map((f, i) => (
        <span
          key={i}
          aria-hidden
          className="absolute block"
          style={{
            left: `${f.left}%`,
            bottom: "-4%",
            opacity: 0,
            animation: `firefly-rise ${f.dur}s linear ${f.delay}s infinite`,
            filter: f.soft ? "blur(1.5px)" : undefined,
          }}
        >
          <span
            className="block rounded-full"
            style={{
              width: f.size,
              height: f.size,
              margin: "10px",
              background: f.color,
              boxShadow: `0 0 10px 2px ${f.color}`,
              animation: `firefly-glow ${f.glowdur}s ease-in-out ${f.delay}s infinite`,
            }}
          />
        </span>
      ))}
    </>
  );
};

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

/** A stat that counts up on the board; renders its final value by default. */
const Count = ({ v, d = 0, s = "" }: { v: number; d?: number; s?: string }) => (
  <span data-count={v} data-decimals={d} data-suffix={s}>
    {(v || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) + s}
  </span>
);

type Item = { id: string; col: number; row: number; w: number; h: number; node: ReactNode; boost?: number };

// Wrap a value into [-T/2, T/2): the board repeats forever in every direction.
const wrapAround = (v: number, T: number) => (((v + T / 2) % T) + T) % T - T / 2;

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The year board (/wrap): every wrap card floating on an endless canvas, the
 * main Wrapped card in the middle. Drag, swipe, scroll or use the arrow keys
 * to wander; tap a card to open it full size.
 */
const Wrap = () => {
  const { loading, failed, retry, profile, activities } = useWrapData();
  const wrapYear = currentWrapYear();
  const runActivities = useMemo(() => activities.filter(isRunActivity), [activities]);
  const stats = useWrapStats(runActivities, profile);
  const badges = useBadges(runActivities);
  const embedded = useMemo(() => ({ profile, activities: runActivities }), [profile, runActivities]);

  const viewRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [focus, setFocus] = useState<number | null>(null);
  const [moved, setMoved] = useState(false);

  const userName = profile?.firstname ? String(profile.firstname).toUpperCase() : "ATHLETE";
  const handle = profile?.username ? `@${profile.username}` : profile?.firstname ? `@${String(profile.firstname).toLowerCase()}` : "@athlete";

  const items: Item[] = useMemo(() => {
    if (!stats) return [];
    const s = stats;
    const longestKm = s.topLongestRuns[0] ? s.topLongestRuns[0].distance / 1000 : 0;
    const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const year = wrapYear;
    void months; void year; void longestKm;
    return [
    {
      id: "c2", col: -1, row: -1, w: 560, h: 720,
      node: (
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
                  value={<div data-zoom><Count v={s.totalKm} d={1} /></div>}>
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
                              <Count v={a.times} d={1} s="×" />
                            ) : (
                              <Count v={a.pct} s="%" />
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
      ),
    },
    {
      id: "c1", col: 0, row: -1, w: 700, h: 540,
      node: (
        <Card
                index={1}
                label="The intro"
                bold="navy"
                className="w-[min(92vw,640px)] !overflow-visible md:!h-[min(72vh,540px)]"
              >
                <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[24px] opacity-[0.05] mix-blend-soft-light"
                  style={{ backgroundImage: `url(${maskImage})`, backgroundSize: "cover", backgroundPosition: "center", filter: "grayscale(60%)" }} />
                <div className="relative grid flex-1 grid-cols-1 items-center gap-3 md:grid-cols-[1.1fr_0.9fr]">
                  {/* Text sits ABOVE the out-of-bounds mascot (z-20 vs z-10) and long
                      names step down a size, so the name never runs under the dog. */}
                  <div className="relative z-20 flex h-full flex-col justify-center text-left">
                    <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-white/50">Hey</p>
                    <h1 className={`mt-1.5 break-words font-grotesk uppercase leading-[0.95] text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.35)] ${String(userName).length > 8 ? "text-4xl md:text-5xl" : "text-5xl md:text-6xl"}`}>{userName}</h1>
                    <p className="mt-3 font-condiment text-3xl text-[#FFB84D] md:text-4xl">let's see how your {wrapYear} ran.</p>
                    <div className="mt-6 space-y-1.5 font-grotesk text-xl uppercase text-white/80">
                      <p>Every mile.</p>
                      <p>Every choice.</p>
                      <p className="text-[#FFB84D]">Every time you showed up.</p>
                    </div>
                    <div className="flex items-center gap-3 pt-7 font-mono text-[10px] uppercase tracking-[0.3em] text-white/35">
                      <span className="h-px w-8 bg-white/15" />
                      drag around <Move className="h-3.5 w-3.5" />
                    </div>
                  </div>
                  <div className="relative min-h-[180px] md:min-h-[300px]">
                    <div className="absolute left-1/2 top-1/2 h-[70%] w-[70%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#FFB84D]/15 blur-[60px]" />
                    <img
                      src="/oob-mascot-runner.webp"
                      alt=""
                      aria-hidden
                      loading="eager"
                      className="absolute -top-12 right-[-3rem] z-10 w-[280px] max-w-none rotate-2 select-none md:-top-16 md:right-[-3.5rem] md:w-[340px]"
                      style={{ ...OOB_FEATHER, filter: OOB_SHADOW }}
                    />
                  </div>
                </div>
              </Card>
      ),
    },
    {
      id: "c3", col: 1, row: -1, w: 560, h: 720,
      node: (
        <Card
                index={3}
                label="Time on feet"
                bold="grunge"
                bgImage="/fight-club.webp"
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
                      <Count v={Math.floor(s.totalMinutes / 60)} />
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
                        <Count v={s.totalMinutes / 139} d={1} s="×" />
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
      ),
    },
    {
      id: "c9", col: 2, row: -1, w: 900, h: 560,
      node: (
        <Card
                index={9}
                label="Hall of fame"
                bold="maroon"
                wide
                bgImage="/hall-of-fame.webp"
                bgOpacity={0.42}
                washOpacity={0.3}
              >
                <div className="text-center">
                  <h2 className="font-grotesk text-4xl uppercase text-white">Hall of Fame</h2>
                  <p className="mt-1 font-mono text-xs text-white/40">every drop of sweat, every kilometer, every streak.</p>
                </div>
                <div className="grid flex-1 grid-cols-3 items-center gap-x-4 gap-y-6 py-2 md:grid-cols-5">
                  {badges.map((badge) => (
                    <div key={badge.id} className={`group flex flex-col items-center transition duration-300 ${badge.unlocked ? "" : "opacity-35 grayscale"}`}>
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
      ),
    },
    {
      id: "c7", col: -1, row: 0, w: 700, h: 540,
      node: (
        <Card
                index={7}
                label="Year in pixels"
                bold="navy"
                className="w-[min(92vw,720px)] md:!h-[min(72vh,540px)]"
              >
                {(() => {
                  const year = runActivities[0] ? new Date(runActivities[0].start_date_local).getFullYear() : new Date().getFullYear();
                  const runDates: Set<string> = (s as any).runDates || new Set();
                  return (
                    <div className="flex flex-1 flex-col">
                      <div className="flex items-start justify-between text-center sm:text-left">
                        <div>
                          <Label>Level progress</Label>
                          <h2 className="mt-1 font-grotesk text-3xl uppercase leading-none text-white md:text-4xl">
                            Year in pixels <span className="ml-1">👾</span>
                          </h2>
                          <p className="mt-1.5 font-mono text-xs text-white/50">12 months. {s.runDates.size} active days. A whole new you.</p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/50">Active days</p>
                          <p className="mt-1 font-grotesk text-4xl leading-none text-[#ccff00] md:text-5xl">
                            <Count v={s.runDates.size} />
                          </p>
                          <p className="mt-0.5 font-mono text-xs text-white/50">/ 365</p>
                        </div>
                      </div>
                      <div className="mt-6 grid flex-1 grid-cols-4 content-center gap-2.5 sm:grid-cols-6 md:gap-3">
                        {months.map((month, mIdx) => {
                          const daysInMonth = new Date(year, mIdx + 1, 0).getDate();
                          const runCount = runActivities.filter((a) => new Date(a.start_date_local).getMonth() === mIdx).length;
                          return (
                            <div key={month} className={`rounded-xl border p-2.5 transition-colors ${
                              runCount > 0 ? "border-[#ccff00]/25 bg-white/[0.05]" : "border-white/[0.05] bg-white/[0.02]"
                            }`}>
                              <div className="flex items-center justify-between">
                                <span className={`font-mono text-[10px] font-bold uppercase ${runCount > 0 ? "text-[#ccff00]" : "text-white/35"}`}>{month}</span>
                                <span className="font-mono text-[10px] text-white/40">{runCount}</span>
                              </div>
                              <div className="mt-2 grid grid-cols-7 gap-[3px]">
                                {Array.from({ length: daysInMonth }, (_, dIdx) => {
                                  const dateStr = `${year}-${String(mIdx + 1).padStart(2, "0")}-${String(dIdx + 1).padStart(2, "0")}`;
                                  const isRunDay = runDates.has(dateStr);
                                  return (
                                    <span
                                      key={dIdx}
                                      title={dateStr}
                                      className={`aspect-square rounded-[2px] ${isRunDay ? "bg-[#ccff00] shadow-[0_0_5px_#ccff00]" : "bg-white/[0.09]"}`}
                                    />
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </Card>
      ),
    },
    {
      id: "main", col: 0, row: 0, w: 380, h: 760, boost: 1.3,
      node: (
        <Cards embedded={embedded} />
      ),
    },
    {
      id: "c5", col: 1, row: 0, w: 560, h: 720,
      node: (
        <Card
                index={5}
                label="Longest run"
                bold="alps"
                bgImage="/hannibal-alpine.webp"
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
                  value={<div data-zoom><Count v={longestKm} d={1} /></div>}>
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
      ),
    },
    {
      id: "c4", col: 2, row: 0, w: 560, h: 720,
      node: (
        <Card
                index={4}
                label="Energy"
                bold="oven"
                bgImage="/pizza-run.webp"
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
                    <div data-zoom><Count v={s.calories} /></div>
                  }>
                  <div>
                    <p className="font-ink text-xl font-bold leading-tight text-[#FFF3E2] md:text-2xl">
                      <Count v={Math.floor(s.calories / (285 * 8))} /> pizzas' worth of calories.
                    </p>
                    <p className="mt-2 font-ink leading-[0.95] text-[#FFF3E2]">
                      <span className="text-6xl md:text-7xl">
                        <Count v={s.calories / 285} d={0} />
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
      ),
    },
    {
      id: "c6", col: -1, row: 1, w: 560, h: 720,
      node: (
        <Card
                index={6}
                label="Fastest run"
                bold="savanna"
                bgImage="/Cheetah-Sprint.webp"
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
                      <Count v={s.fastest ? +(s.fastest.average_speed * 3.6).toFixed(1) : 0} d={1} /> km/h. The savannah better watch out.
                    </p>
                  </div>
                </StatBody>
              </Card>
      ),
    },
    {
      id: "c12", col: 0, row: 1, w: 560, h: 600,
      node: (
        <Card
                index={12}
                label="Running soul"
                bold="jungle"
                bgImage="/Rainy-Jungle.webp"
                bgOpacity={0.65}
                washOpacity={0.4}
                className="w-[min(90vw,520px)] md:!h-[min(74vh,560px)]"
              >
                <div className="flex flex-1 flex-col items-center justify-center text-center">
                  <div className="relative">
                    <div className="absolute inset-0 rounded-full bg-[#7FB069]/15 blur-[50px]" />
                    <img
                      src={s.animal.image}
                      alt={s.animal.animal}
                      className="relative h-40 object-contain drop-shadow-2xl transition-transform duration-700 hover:scale-105"
                      onError={(e) => {
                        e.currentTarget.src = `https://placehold.co/800x800/1a1a1a/ffffff/png?text=${s.animal.animal.replace(/ /g, "+")}`;
                      }}
                    />
                  </div>
                  <p className="mt-9 font-mono text-[11px] uppercase tracking-[0.3em] text-white/60">
                    According to your performance, you are
                  </p>
                  <h3 className="mt-3 font-grotesk text-5xl uppercase leading-none text-white md:text-6xl">
                    {s.animal.name}
                  </h3>
                  <p className="mt-4 font-condiment text-2xl text-[#7FB069]">"{s.animal.desc}"</p>
                </div>
              </Card>
      ),
    },
    {
      id: "c10", col: 1, row: 1, w: 900, h: 560,
      node: (
        <Card
                index={10}
                label="The numbers"
                bold="emerald"
                wide
                bgImage="/Misty-Mountain-Valley.webp"
                bgOpacity={0.7}
                washOpacity={0.5}
              >
                <Fireflies />
                <div className="text-center">
                  <Label>Not just kilometers. Not just calories.</Label>
                  <p className="mt-4 font-grotesk text-[80px] leading-none text-white sm:text-[130px] md:text-[170px]">
                    <Count v={s.runCount} />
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
      ),
    },
    {
      id: "c8", col: 2, row: 1, w: 560, h: 720,
      node: (
        <Card
                index={8}
                label="The engine"
                bold="pulse"
                bgImage="/Heart-Engine.webp"
                bgOpacity={0.55}
                washOpacity={0.4}
                className="w-[min(92vw,620px)]"
              >
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                  {/* coral pulse glow, off-center like the art's highlights */}
                  <div
                    className="absolute right-[8%] top-[5%] h-28 w-28 rounded-full"
                    style={{ background: "radial-gradient(circle, #FB723C 0%, #FB723C 30%, rgba(251,114,60,0.3) 52%, transparent 70%)", opacity: 0.4, filter: "blur(2px)" }}
                  />
                  {/* bottom fade back into the deep crimson for calm ground */}
                  <div className="absolute inset-x-0 bottom-0 h-1/3" style={{ background: "linear-gradient(to top, rgba(74,10,20,0.72), transparent)" }} />
                </div>
                <p className="relative z-10 font-mono text-sm font-bold uppercase tracking-[0.3em] text-[#FFDFE3]" style={{ textShadow: "0 1px 2px rgba(0,0,0,0.45)" }}>
                  Your body did this
                </p>
                <div className="relative z-10 mt-8 flex flex-col justify-center gap-6">
                  <div className="rounded-2xl border p-5 text-center" style={{ background: "var(--panel)", borderColor: "var(--panel-brd)" }}>
                    <p className="font-mono text-[11px] font-bold uppercase tracking-[0.35em] text-[#FB723C]">Heart beats</p>
                    <p className="mt-2 font-grotesk text-5xl leading-none text-[#FFDFE3]">~<Count v={s.beats} /></p>
                  </div>
                  <div className="rounded-2xl border p-5 text-center" style={{ background: "var(--panel)", borderColor: "var(--panel-brd)" }}>
                    <p className="font-mono text-[11px] font-bold uppercase tracking-[0.35em] text-[#FB723C]">Steps taken</p>
                    <p className="mt-2 font-grotesk text-5xl leading-none text-[#FFDFE3]">~<Count v={s.steps} /></p>
                  </div>
                </div>
              </Card>
      ),
    },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, badges, embedded]);

  // ---- the endless canvas: pan state lives in a ref, written per frame ----
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !items.length) return;
    const still = reduceMotion();
    const st = { x: 0, y: 0, vx: 0, vy: 0, tx: null as number | null, ty: null as number | null };
    let raf = 0;
    let dirty = true;

    const cols = 4, rows = 3;
    const maxW = Math.max(...items.map((i) => i.w * (i.boost ?? 1))), maxH = Math.max(...items.map((i) => i.h * (i.boost ?? 1)));
    // User zoom on top of the base scale. Zooming out needs no copies: cells are
    // sized from the viewport, so cards shrink and spread across the screen
    // until the whole board is in view.
    const zoom = { v: 1, t: 1, min: 0.4, max: 1.8 };
    const baseZ = () => {
      const vw = view.clientWidth;
      return vw < 640 ? 0.42 : Math.min(0.6, Math.max(0.45, vw / 2600));
    };
    const setRange = () => {
      const b = baseZ();
      // smallest zoom: every card fits its cell with room to spare
      const fitZ = Math.min((0.85 * view.clientWidth) / (cols * maxW), (0.85 * view.clientHeight) / ((rows + 0.5) * maxH));
      zoom.min = Math.min(1, Math.max(0.45, fitZ / b));
      zoom.t = Math.min(zoom.max, Math.max(zoom.min, zoom.t));
    };
    setRange();
    const zoomTo = (t: number) => {
      zoom.t = Math.min(zoom.max, Math.max(zoom.min, t));
      if (still) zoom.v = zoom.t - 1e-4;
    };

    const metrics = () => {
      const vw = view.clientWidth, vh = view.clientHeight;
      const z = baseZ() * zoom.v;
      // Tiles must be wider/taller than the screen plus a card, so a card never
      // has to be on screen twice at once.
      const cellW = Math.max(maxW + 100, (vw / z + maxW + 60) / cols);
      const cellH = Math.max(maxH + 100, (vh / z + maxH + 60) / rows);
      return { vw, vh, z, cellW, cellH, tileW: cellW * cols * z, tileH: cellH * rows * z };
    };
    let m = metrics();

    const place = () => {
      items.forEach((it, i) => {
        const el = slotRefs.current[i];
        if (!el) return;
        const bx = it.col * m.cellW * m.z;
        // odd columns sit half a row lower: reads as scattered, not a grid
        const by = (it.row + (Math.abs(it.col) % 2 ? 0.5 : 0)) * m.cellH * m.z;
        const cx = m.vw / 2 + wrapAround(bx + st.x, m.tileW);
        const cy = m.vh / 2 + wrapAround(by + st.y, m.tileH);
        // the main card is drawn a size up: it's the one people came for
        const k = m.z * (it.boost ?? 1);
        const w = it.w * k, h = it.h * k;
        const off = cx + w / 2 < -40 || cx - w / 2 > m.vw + 40 || cy + h / 2 < -40 || cy - h / 2 > m.vh + 40;
        el.style.visibility = off ? "hidden" : "visible";
        el.style.transform = `translate3d(${cx - w / 2}px, ${cy - h / 2}px, 0) scale(${k})`;
      });
    };

    const tick = () => {
      if (Math.abs(zoom.t - zoom.v) > 1e-4) {
        // keep the card under the screen centre where it is while scaling
        const oldW = m.tileW, oldH = m.tileH;
        zoom.v += (zoom.t - zoom.v) * (still ? 1 : 0.16);
        if (Math.abs(zoom.t - zoom.v) <= 1e-4) zoom.v = zoom.t;
        m = metrics();
        const kx = m.tileW / oldW, ky = m.tileH / oldH;
        st.x *= kx; st.y *= ky;
        if (st.tx !== null) st.tx *= kx;
        if (st.ty !== null) st.ty *= ky;
        dirty = true;
      }
      if (st.tx !== null && st.ty !== null) {
        // glide to a target (recenter / arrow keys)
        const k = still ? 1 : 0.14;
        st.x += (st.tx - st.x) * k;
        st.y += (st.ty - st.y) * k;
        if (Math.abs(st.tx - st.x) < 0.5 && Math.abs(st.ty - st.y) < 0.5) { st.x = st.tx; st.y = st.ty; st.tx = st.ty = null; }
        dirty = true;
      } else if (!drag.active && (Math.abs(st.vx) > 0.05 || Math.abs(st.vy) > 0.05)) {
        st.x += st.vx; st.y += st.vy;
        st.vx *= 0.93; st.vy *= 0.93;
        dirty = true;
      }
      if (dirty) { place(); dirty = false; }
      raf = requestAnimationFrame(tick);
    };

    // drag: only becomes a drag after 6px, so taps and buttons still click
    const drag = { down: false, active: false, id: 0, sx: 0, sy: 0, lx: 0, ly: 0, lt: 0, justDragged: false };
    const pts = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; z: number } | null = null;
    const spread = () => {
      const [a, b] = [...pts.values()];
      return Math.hypot(a.x - b.x, a.y - b.y) || 1;
    };
    const onDown = (e: PointerEvent) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        // second finger: stop panning, start pinching
        pinch = { d: spread(), z: zoom.t };
        drag.down = drag.active = false;
        drag.justDragged = true;
        setMoved(true);
        return;
      }
      if (e.button !== 0) return;
      drag.down = true; drag.active = false; drag.id = e.pointerId;
      drag.sx = drag.lx = e.clientX; drag.sy = drag.ly = e.clientY; drag.lt = performance.now();
      st.vx = st.vy = 0; st.tx = st.ty = null;
    };
    const onMove = (e: PointerEvent) => {
      if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) { zoomTo(pinch.z * (spread() / pinch.d)); return; }
      if (!drag.down || e.pointerId !== drag.id) return;
      if (!drag.active && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) {
        drag.active = true;
        view.setPointerCapture(e.pointerId);
        view.style.cursor = "grabbing";
        setMoved(true);
      }
      if (!drag.active) return;
      const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly;
      const now = performance.now(), dt = Math.max(1, now - drag.lt);
      st.x += dx; st.y += dy;
      st.vx = still ? 0 : (dx / dt) * 16; st.vy = still ? 0 : (dy / dt) * 16;
      drag.lx = e.clientX; drag.ly = e.clientY; drag.lt = now;
      dirty = true;
    };
    const onUp = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (e.pointerId !== drag.id) return;
      drag.justDragged = drag.active;
      drag.down = drag.active = false;
      view.style.cursor = "";
      if (performance.now() - drag.lt > 80) st.vx = st.vy = 0;
    };
    const onClickCapture = (e: MouseEvent) => {
      if (drag.justDragged) { e.stopPropagation(); e.preventDefault(); drag.justDragged = false; }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        // trackpad pinch arrives as ctrl+wheel
        zoomTo(zoom.t * Math.exp(-e.deltaY * 0.01));
        setMoved(true);
        return;
      }
      const dx = e.shiftKey ? e.deltaY : e.deltaX, dy = e.shiftKey ? 0 : e.deltaY;
      st.x -= dx; st.y -= dy; st.tx = st.ty = null; st.vx = st.vy = 0;
      dirty = true;
      setMoved(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "-" || e.key === "_") { zoomTo(zoom.t / 1.5); return; }
      if (e.key === "=" || e.key === "+") { zoomTo(zoom.t * 1.5); return; }
      const step = 260;
      const d = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
      if (!d) return;
      e.preventDefault();
      st.tx = (st.tx ?? st.x) + d[0]; st.ty = (st.ty ?? st.y) + d[1];
    };
    const onResize = () => { setRange(); m = metrics(); dirty = true; };
    const onZoom = (e: Event) => {
      const d = (e as CustomEvent<string>).detail;
      zoomTo(d === "out" ? zoom.t / 1.6 : zoom.t * 1.6);
      setMoved(true);
    };
    const onRecenter = () => {
      // the nearest copy of the centre: the main card sits at (0, 0)
      st.vx = st.vy = 0;
      st.tx = st.x - wrapAround(st.x, m.tileW);
      st.ty = st.y - wrapAround(st.y, m.tileH);
    };

    view.addEventListener("pointerdown", onDown);
    view.addEventListener("pointermove", onMove);
    view.addEventListener("pointerup", onUp);
    view.addEventListener("pointercancel", onUp);
    view.addEventListener("click", onClickCapture, true);
    view.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    window.addEventListener("rw-recenter", onRecenter);
    window.addEventListener("rw-zoom", onZoom);
    raf = requestAnimationFrame(tick);

    // count-ups on the board's stats, once
    if (!still) {
      view.querySelectorAll<HTMLElement>("[data-count]").forEach((el, i) => {
        const target = parseFloat(el.dataset.count || "0");
        const d = parseInt(el.dataset.decimals || "0", 10);
        const suffix = el.dataset.suffix || "";
        const o = { v: 0 };
        gsap.to(o, {
          v: target, duration: 1.6, delay: 0.5 + (i % 6) * 0.05, ease: "power2.out",
          onUpdate: () => {
            el.textContent = o.v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) + suffix;
          },
        });
      });
    }

    return () => {
      cancelAnimationFrame(raf);
      view.removeEventListener("pointerdown", onDown);
      view.removeEventListener("pointermove", onMove);
      view.removeEventListener("pointerup", onUp);
      view.removeEventListener("pointercancel", onUp);
      view.removeEventListener("click", onClickCapture, true);
      view.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("rw-recenter", onRecenter);
      window.removeEventListener("rw-zoom", onZoom);
    };
  }, [items]);

  useEffect(() => {
    if (focus === null) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFocus(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#05040a]">
        <div className="text-center">
          <p className="font-mono text-xs uppercase tracking-[0.4em] text-white/40">/ loading</p>
          <p className="mt-3 font-grotesk text-4xl uppercase text-white">Laying out your <span className="font-condiment normal-case text-[#FFB84D]">{wrapYear}</span></p>
        </div>
      </div>
    );
  }

  if (failed || !stats) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-[#05040a] px-6 text-center text-white">
        <p className="font-mono text-xs uppercase tracking-[0.4em] text-white/40">{failed ? "/ no signal" : "/ empty"}</p>
        <p className="font-grotesk text-4xl uppercase">{failed ? "Strava didn't answer" : `No ${wrapYear} runs found`}</p>
        <p className="max-w-sm font-mono text-sm text-white/50">
          {failed ? "Probably a hiccup on their side. Give it a second and try again." : "Walks, rides and swims don't count here. Log a run on Strava and come back."}
        </p>
        {failed ? (
          <button onClick={retry} className="mt-2 rounded-full bg-[#FFB84D] px-6 py-2 font-mono text-xs uppercase tracking-[0.2em] text-black transition active:scale-[0.97]">Try again</button>
        ) : (
          <Link to="/dashboard" className="mt-2 rounded-full bg-[#FFB84D] px-6 py-2 font-mono text-xs uppercase tracking-[0.2em] text-black transition active:scale-[0.97]">Back to dashboard</Link>
        )}
      </div>
    );
  }

  const order = (it: Item) => Math.abs(it.col) + Math.abs(it.row);
  const fit = (it: Item) => Math.min(1, (window.innerHeight - 96) / it.h, (window.innerWidth - 24) / it.w);

  return (
    <main className="rw-board fixed inset-0 overflow-hidden bg-[#05040a] text-white">
      <style>{`
        .rw-board [data-card]{margin:0!important}
        .rw-slot [data-card]{width:100%!important;height:100%!important}
        @keyframes rw-float{0%,100%{transform:translate3d(0,-7px,0) rotate(-.35deg)}50%{transform:translate3d(0,7px,0) rotate(.35deg)}}
        @keyframes rw-in{from{opacity:0;transform:translate3d(0,40px,0) scale(.86)}to{opacity:1;transform:none}}
        @media (prefers-reduced-motion: reduce){.rw-float,.rw-enter{animation:none!important}}
      `}</style>
      <Starfield className="pointer-events-none absolute inset-0 h-full w-full" density={2.4} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_55%_45%_at_50%_50%,rgba(255,184,77,0.07),transparent_70%)]" />

      <div ref={viewRef} className="absolute inset-0 cursor-grab touch-none select-none" aria-label={`${wrapYear} wrap cards. Drag or use the arrow keys to look around.`}>
        {items.map((it, i) => (
          <div
            key={it.id}
            ref={(el) => (slotRefs.current[i] = el)}
            className="absolute left-0 top-0 origin-top-left will-change-transform"
            style={{ width: it.w, height: it.h, visibility: "hidden" }}
          >
            <div className="rw-enter h-full w-full" style={{ animation: `rw-in .9s cubic-bezier(.16,1,.3,1) ${0.08 + order(it) * 0.12}s both` }}>
              <div className="rw-float h-full w-full" style={{ animation: `rw-float ${7 + (i % 4) * 1.3}s ease-in-out ${-(i * 1.7)}s infinite` }}>
                {it.id === "main" ? (
                  <div className="flex h-full w-full items-center justify-center">{it.node}</div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setFocus(i)}
                    aria-label="Open card"
                    className="rw-slot block h-full w-full cursor-[inherit] rounded-[24px] text-left transition-transform duration-200 hover:scale-[1.015] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFB84D]"
                  >
                    {it.node}
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-24 bg-gradient-to-b from-[#05040a] to-transparent" />
      {/* top bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 px-4 py-4 font-mono text-[11px] uppercase tracking-[0.3em] md:px-8">
        <div className="pointer-events-auto flex items-center gap-3">
          <Link to="/dashboard" className="rounded-full border border-white/10 bg-[#141317]/80 px-3 py-2 text-white/70 backdrop-blur transition-colors hover:text-white">← Hub</Link>
          <span className="hidden text-white/60 sm:inline">{handle}</span>
          <span className="hidden text-[#FFB84D] sm:inline">/ {wrapYear} wrapped</span>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
        <button
          onClick={openTipJar}
          aria-label="Tip jar"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#141317]/80 px-3 py-2 text-white/70 backdrop-blur transition hover:border-[#FFB84D] hover:text-[#FFB84D] active:scale-[0.97]"
        >
          <Coffee className="h-3.5 w-3.5" /><span className="hidden md:inline">Tip jar</span>
        </button>
        <Link
          to="/wrap/race"
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[#FFB84D]/40 bg-[#141317]/80 px-3 py-2 text-[#FFB84D] backdrop-blur transition hover:bg-[#FFB84D] hover:text-black active:scale-[0.97]"
        >
          <Play className="h-3 w-3 fill-current" /> Run it again
        </Link>
        </div>
      </header>

      {/* bottom */}
      <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-3 px-4 pb-4 md:px-8 md:pb-6">
        <p className={`whitespace-nowrap rounded-full bg-[#05040a]/70 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.25em] text-white/60 transition-opacity duration-700 ${moved ? "opacity-0" : "opacity-100"}`}>
          <Move className="mr-1.5 inline h-3.5 w-3.5" />drag around<span className="hidden sm:inline"> · pinch or − to zoom out · tap a card</span>
        </p>
        <div className="pointer-events-auto flex shrink-0 items-center gap-2">
        <div className="flex overflow-hidden rounded-full border border-white/10 bg-[#141317]/80 backdrop-blur">
          <button
            onClick={() => window.dispatchEvent(new CustomEvent("rw-zoom", { detail: "out" }))}
            aria-label="Zoom out"
            className="flex h-10 w-11 items-center justify-center text-white/80 transition hover:text-[#FFB84D] active:scale-[0.94]"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="my-2 w-px bg-white/10" />
          <button
            onClick={() => window.dispatchEvent(new CustomEvent("rw-zoom", { detail: "in" }))}
            aria-label="Zoom in"
            className="flex h-10 w-11 items-center justify-center text-white/80 transition hover:text-[#FFB84D] active:scale-[0.94]"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
        <button
          onClick={() => window.dispatchEvent(new Event("rw-recenter"))}
          className="pointer-events-auto inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-[#141317]/80 px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.25em] text-white/80 backdrop-blur transition hover:border-[#FFB84D] hover:text-[#FFB84D] active:scale-[0.97]"
        >
          <LocateFixed className="h-3.5 w-3.5" /> My card
        </button>
        </div>
      </footer>

      {/* one card, full size */}
      {focus !== null && items[focus] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Card"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm"
          style={{ animation: "rw-in .35s cubic-bezier(.16,1,.3,1) both" }}
          onClick={() => setFocus(null)}
        >
          <div
            className="rw-slot relative"
            style={{ width: items[focus].w * fit(items[focus]), height: items[focus].h * fit(items[focus]) }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="origin-top-left" style={{ width: items[focus].w, height: items[focus].h, transform: `scale(${fit(items[focus])})` }}>
              {items[focus].node}
            </div>
          </div>
          <button
            onClick={() => setFocus(null)}
            aria-label="Close"
            className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-[#141317] text-white transition hover:border-[#FFB84D] hover:text-[#FFB84D]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}
    </main>
  );
};

export default Wrap;
